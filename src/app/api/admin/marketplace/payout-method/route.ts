import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;

const PAYOUT_METHODS = [
  "not_configured",
  "paystack_subaccount",
  "international_bank",
] as const;

type PayoutMethod = (typeof PAYOUT_METHODS)[number];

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

function isPayoutMethod(value: unknown): value is PayoutMethod {
  return (
    typeof value === "string" &&
    PAYOUT_METHODS.includes(value as PayoutMethod)
  );
}

async function requireAdmin(): Promise<boolean> {
  try {
    return await isAdminAuthenticated();
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin())) {
      return jsonResponse(
        { error: "Admin authentication required." },
        401,
      );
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

    const contentLength = Number(
      request.headers.get("content-length") || "0",
    );

    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_BODY_BYTES
    ) {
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
      return jsonResponse({ error: "Invalid request body." }, 400);
    }

    const payload = body as Record<string, unknown>;

    const supplierId =
      typeof payload.supplierId === "string"
        ? payload.supplierId.trim()
        : "";

    const newMethod = payload.newMethod;
    const note =
      typeof payload.note === "string" ? payload.note.trim() : "";

    if (!supplierId || !isValidSupplierId(supplierId)) {
      return jsonResponse({ error: "A valid supplier ID is required." }, 400);
    }

    if (!isPayoutMethod(newMethod)) {
      return jsonResponse({ error: "Invalid payout method." }, 400);
    }

    if (
      payload.note !== undefined &&
      typeof payload.note !== "string"
    ) {
      return jsonResponse({ error: "Invalid administrator note." }, 400);
    }

    if (note.length > 1000) {
      return jsonResponse(
        { error: "Administrator note must not exceed 1,000 characters." },
        400,
      );
    }

    const { data: profileData, error: profileError } = await supabaseAdmin
      .from("marketplace_supplier_profiles")
      .select("id, verification_status, payout_method")
      .eq("id", supplierId)
      .maybeSingle();

    if (profileError) {
      console.error(
        "Admin payout-method supplier lookup failed:",
        profileError.message,
      );

      return jsonResponse(
        { error: "Unable to retrieve supplier payout configuration." },
        500,
      );
    }

    const profile = profileData as unknown as {
      id: string;
      verification_status: string;
      payout_method: string;
    } | null;

    if (!profile) {
      return jsonResponse({ error: "Supplier not found." }, 404);
    }

    if (!isPayoutMethod(profile.payout_method)) {
      return jsonResponse(
        { error: "Supplier has an invalid existing payout configuration." },
        409,
      );
    }

    // Derive the Paystack environment exclusively from the server secret.
    // Never accept an environment or test-mode flag from the browser.
    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    let useTestSubaccount = false;

    if (newMethod === "paystack_subaccount") {
      if (
        !secretKey ||
        (!secretKey.startsWith("sk_test_") &&
          !secretKey.startsWith("sk_live_"))
      ) {
        return jsonResponse(
          { error: "Paystack environment is not configured correctly." },
          503,
        );
      }

      useTestSubaccount = secretKey.startsWith("sk_test_");
    }

    const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
      "admin_set_marketplace_supplier_payout_method",
      {
        p_supplier_id: supplierId,
        p_expected_method: profile.payout_method,
        p_new_method: newMethod,
        p_use_test_subaccount: useTestSubaccount,
        p_note: note || null,
      },
    );

    if (rpcError) {
      const message = rpcError.message || "";

      console.error("Admin payout-method update rejected:", message);

      if (
        message.includes("Payout method changed") ||
        message.includes("already selected")
      ) {
        return jsonResponse(
          { error: message || "Payout configuration changed. Refresh and retry." },
          409,
        );
      }

      if (
        message.includes("Supplier not found") ||
        message.includes("Supplier profile")
      ) {
        return jsonResponse({ error: "Supplier not found." }, 404);
      }

      if (
        message.includes("must be approved") ||
        message.includes("must be active") ||
        message.includes("not configured") ||
        message.includes("not approved") ||
        message.includes("valid Paystack subaccount") ||
        message.includes("International bank details")
      ) {
        return jsonResponse({ error: message }, 409);
      }

      if (message.includes("Invalid") || message.includes("Required")) {
        return jsonResponse({ error: message }, 400);
      }

      return jsonResponse(
        { error: "Unable to update supplier payout configuration." },
        500,
      );
    }

    const result = rpcData as unknown as {
      success?: boolean;
      supplier_id?: string;
      previous_method?: string;
      payout_method?: string;
      updated_at?: string;
    } | null;

    if (
      !result ||
      result.success !== true ||
      result.supplier_id !== supplierId ||
      result.payout_method !== newMethod
    ) {
      console.error("Admin payout-method RPC returned an unexpected result.");

      return jsonResponse(
        { error: "Payout configuration could not be confirmed." },
        500,
      );
    }

    return jsonResponse({
      success: true,
      message: "Supplier payout method updated successfully.",
      payout: {
        supplierId: result.supplier_id,
        previousMethod: result.previous_method,
        payoutMethod: result.payout_method,
        updatedAt: result.updated_at,
      },
    });
  } catch (error) {
    console.error(
      "Admin payout-method request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return jsonResponse(
      { error: "Unable to update supplier payout configuration." },
      500,
    );
  }
}