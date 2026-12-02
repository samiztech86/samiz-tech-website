import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decryptPayoutData } from "@/lib/marketplace/payout-encryption";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE = "marketplace_supplier_international_payouts";
const AUDIT_TABLE = "marketplace_supplier_payout_audit";
const MAX_BODY_BYTES = 8 * 1024;

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      Vary: "Cookie",
    },
  });
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isValidSupplierId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

async function requireAdmin(): Promise<boolean> {
  try {
    return await isAdminAuthenticated();
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return jsonResponse({ error: "Admin authentication required." }, 401);
    }

    const supplierId = request.nextUrl.searchParams.get("supplierId")?.trim();

    if (!supplierId || !isValidSupplierId(supplierId)) {
      return jsonResponse(
        { error: "A valid supplierId query parameter is required." },
        400,
      );
    }

    const { data: payout, error: payoutError } = await supabaseAdmin
      .from(TABLE)
      .select(
        "supplier_id, encrypted_payload, encryption_iv, encryption_auth_tag, encryption_version, bank_country, settlement_currency, account_last4, review_status, submitted_at, reviewed_at, reviewed_by, admin_note",
      )
      .eq("supplier_id", supplierId)
      .maybeSingle();

    if (payoutError) {
      return jsonResponse(
        { error: "Unable to retrieve international payout record." },
        500,
      );
    }

    if (!payout) {
      return jsonResponse({ error: "Payout record not found." }, 404);
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("marketplace_supplier_profiles")
      .select("business_name, contact_name, contact_email")
      .eq("id", supplierId)
      .maybeSingle();

    if (profileError) {
      return jsonResponse(
        { error: "Unable to retrieve supplier information." },
        500,
      );
    }

    // Record privileged access before decrypting or returning bank details.
    const { error: auditError } = await supabaseAdmin
      .from(AUDIT_TABLE)
      .insert({
        supplier_id: supplierId,
        event_type: "details_accessed",
        actor_role: "admin",
        actor_id: "admin",
        actor_label: "Samiz admin",
        previous_status: payout.review_status,
        new_status: payout.review_status,
        note: "Admin accessed international payout details.",
      });

    if (auditError) {
      return jsonResponse(
        { error: "Access could not be recorded. Bank details were not disclosed." },
        500,
      );
    }

    const details = decryptPayoutData({
      version: payout.encryption_version,
      iv: payout.encryption_iv,
      ciphertext: payout.encrypted_payload,
      authTag: payout.encryption_auth_tag,
    });

    return jsonResponse({
      supplier: {
        id: supplierId,
        businessName: profile?.business_name ?? null,
        contactName: profile?.contact_name ?? null,
        contactEmail: profile?.contact_email ?? null,
      },
      payout: {
        bankCountry: payout.bank_country,
        settlementCurrency: payout.settlement_currency,
        accountLast4: payout.account_last4,
        reviewStatus: payout.review_status,
        submittedAt: payout.submitted_at,
        reviewedAt: payout.reviewed_at,
        reviewedBy: payout.reviewed_by,
        adminNote: payout.admin_note,
        details,
      },
    });
  } catch {
    return jsonResponse(
      { error: "Unable to process the admin payout-details request." },
      500,
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return jsonResponse({ error: "Admin authentication required." }, 401);
    }

    if (!isSameOrigin(request)) {
      return jsonResponse({ error: "Invalid request origin." }, 403);
    }

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return jsonResponse(
        { error: "Content-Type must be application/json." },
        415,
      );
    }

    const declaredLength = Number(
      request.headers.get("content-length") || "0",
    );

    if (declaredLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Request body is too large." }, 413);
    }

    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Request body is too large." }, 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Invalid request data." }, 400);
    }

    const input = body as Record<string, unknown>;
    const supplierId =
      typeof input.supplierId === "string" ? input.supplierId.trim() : "";
    const action =
      typeof input.action === "string" ? input.action.trim() : "";
    const note =
      typeof input.note === "string" ? input.note.trim() : "";

    if (!isValidSupplierId(supplierId)) {
      return jsonResponse({ error: "A valid supplierId is required." }, 400);
    }

    if (!["approve", "reject", "disable"].includes(action)) {
      return jsonResponse(
        { error: "Action must be approve, reject or disable." },
        400,
      );
    }

    if (note.length > 1000) {
      return jsonResponse(
        { error: "Admin note must not exceed 1,000 characters." },
        400,
      );
    }

    if (action === "reject" && !note) {
      return jsonResponse(
        { error: "Provide a reason when rejecting payout details." },
        400,
      );
    }

    const { data: existing, error: existingError } = await supabaseAdmin
      .from(TABLE)
      .select("review_status")
      .eq("supplier_id", supplierId)
      .maybeSingle();

    if (existingError) {
      return jsonResponse(
        { error: "Unable to retrieve payout review status." },
        500,
      );
    }

    if (!existing) {
      return jsonResponse({ error: "Payout record not found." }, 404);
    }

    if (action === "approve") {
      const accessCutoff = new Date(
        Date.now() - 30 * 60 * 1000,
      ).toISOString();

      const { data: accessEvent, error: accessError } =
        await supabaseAdmin
          .from(AUDIT_TABLE)
          .select("id")
          .eq("supplier_id", supplierId)
          .eq("event_type", "details_accessed")
          .eq("actor_role", "admin")
          .eq("actor_id", "admin")
          .gte("created_at", accessCutoff)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

      if (accessError) {
        return jsonResponse(
          { error: "Unable to verify recent access to the bank details." },
          500,
        );
      }

      if (!accessEvent) {
        return jsonResponse(
          {
            error: "Open and review the supplier's bank details before approval.",
          },
          403,
        );
      }
    }

    const pastTenseByAction: Record<string, string> = {
      approve: "approved",
      reject: "rejected",
      disable: "disabled",
    };

    const pastTense = pastTenseByAction[action];

    const { data: reviewResult, error: reviewError } =
      await supabaseAdmin.rpc(
        "admin_review_marketplace_supplier_international_payout",
        {
          p_supplier_id: supplierId,
          p_expected_status: existing.review_status,
          p_action: action,
          p_note: note || null,
        },
      );

    if (reviewError) {
      const errorMessage = reviewError.message.toLowerCase();

      if (
        errorMessage.includes("changed during review") ||
        errorMessage.includes("already selected")
      ) {
        return jsonResponse(
          {
            error: "The payout record changed during review. Refresh and try again.",
          },
          409,
        );
      }

      if (errorMessage.includes("payout record not found")) {
        return jsonResponse({ error: "Payout record not found." }, 404);
      }

      if (
        errorMessage.includes("open and review") ||
        errorMessage.includes("recent administrator access")
      ) {
        return jsonResponse(
          {
            error: "Open and review the supplier's bank details before approval.",
          },
          403,
        );
      }

      return jsonResponse(
        { error: "Unable to update payout review status and audit record." },
        500,
      );
    }

    const updated = reviewResult as {
      supplier_id?: string;
      review_status?: string;
      reviewed_at?: string;
    } | null;

    if (
      !updated ||
      updated.supplier_id !== supplierId ||
      updated.review_status !== pastTense ||
      !updated.reviewed_at
    ) {
      return jsonResponse(
        { error: "The payout review returned an unexpected result." },
        500,
      );
    }

    return jsonResponse({
      success: true,
      message: `International payout details ${pastTense} successfully.`,
      payout: {
        supplierId: updated.supplier_id,
        reviewStatus: updated.review_status,
        reviewedAt: updated.reviewed_at,
      },
    });
  } catch {
    return jsonResponse(
      { error: "Unable to process the admin payout review." },
      500,
    );
  }
}