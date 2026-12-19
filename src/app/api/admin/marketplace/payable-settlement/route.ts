import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

function isValidUuid(value: string): boolean {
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

    const payableId =
      typeof payload.payableId === "string"
        ? payload.payableId.trim()
        : "";

    const settlementReference =
      typeof payload.settlementReference === "string"
        ? payload.settlementReference.trim()
        : "";

    const note =
      typeof payload.note === "string" ? payload.note.trim() : "";

    if (!payableId || !isValidUuid(payableId)) {
      return jsonResponse({ error: "A valid payable ID is required." }, 400);
    }

    if (
      typeof payload.settlementReference !== "string" ||
      !settlementReference ||
      settlementReference.length > 200
    ) {
      return jsonResponse(
        { error: "A valid settlement reference is required (maximum 200 characters)." },
        400,
      );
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

    const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
      "admin_confirm_marketplace_payable_merchant_settlement",
      {
        p_payable_id: payableId,
        p_settlement_reference: settlementReference,
        p_admin_id: "admin",
        p_admin_label: "Samiz Admin",
        p_note: note || null,
      },
    );

    if (rpcError) {
      const message = rpcError.message || "";

      console.error(
        "Admin merchant settlement confirmation rejected:",
        message,
      );

      if (message.includes("Payable is not awaiting merchant settlement")) {
        return jsonResponse(
          { error: "This payable is no longer awaiting merchant settlement. Refresh the payout record." },
          409,
        );
      }

      if (message.includes("Supplier payable not found")) {
        return jsonResponse({ error: "Supplier payable not found." }, 404);
      }

      if (message.includes("Invalid merchant settlement confirmation details")) {
        return jsonResponse(
          { error: "Invalid settlement confirmation details." },
          400,
        );
      }

      return jsonResponse(
        { error: "Unable to confirm merchant settlement." },
        500,
      );
    }

    const rows = Array.isArray(rpcData) ? rpcData : [];
    const result = rows[0] as {
      result_payable_id?: string;
      result_supplier_id?: string;
      result_previous_status?: string;
      result_status?: string;
      result_settlement_reference?: string;
      result_confirmed_at?: string;
      result_available_at?: string;
    } | undefined;

    if (
      rows.length !== 1 ||
      !result ||
      result.result_payable_id !== payableId ||
      !result.result_supplier_id ||
      result.result_previous_status !== "awaiting_merchant_settlement" ||
      result.result_status !== "available" ||
      result.result_settlement_reference !== settlementReference ||
      !result.result_confirmed_at ||
      !result.result_available_at
    ) {
      console.error(
        "Admin merchant settlement RPC returned an unexpected result.",
      );

      return jsonResponse(
        { error: "Merchant settlement confirmation could not be verified." },
        500,
      );
    }

    return jsonResponse({
      success: true,
      message: "Merchant settlement confirmed. Supplier payable is now available.",
      payable: {
        payableId: result.result_payable_id,
        supplierId: result.result_supplier_id,
        previousStatus: result.result_previous_status,
        status: result.result_status,
        settlementReference: result.result_settlement_reference,
        confirmedAt: result.result_confirmed_at,
        availableAt: result.result_available_at,
      },
    });
  } catch (error) {
    console.error(
      "Admin merchant settlement request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return jsonResponse(
      { error: "Unable to confirm merchant settlement." },
      500,
    );
  }
}