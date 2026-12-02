import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { encryptPayoutData } from "@/lib/marketplace/payout-encryption";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE = "marketplace_supplier_international_payouts";
const MAX_BODY_BYTES = 16 * 1024;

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

function readString(
  value: unknown,
  maxLength: number,
): string | null {
  if (typeof value !== "string") return null;

  const result = value.trim();

  if (!result || result.length > maxLength) return null;

  return result;
}

async function getAuthenticatedUser() {
  const authClient = await createSupabaseRouteHandlerClient();
  const { data, error } = await authClient.auth.getUser();

  if (error || !data.user) return null;

  return data.user;
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return jsonResponse({ error: "Authentication required." }, 401);
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("marketplace_supplier_profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return jsonResponse(
        { error: "Unable to retrieve supplier profile." },
        500,
      );
    }

    if (!profile) {
      return jsonResponse({ error: "Supplier profile not found." }, 404);
    }

    const { data: payout, error: payoutError } = await supabaseAdmin
      .from(TABLE)
      .select(
        "bank_country, settlement_currency, account_last4, review_status, submitted_at, reviewed_at",
      )
      .eq("supplier_id", user.id)
      .maybeSingle();

    if (payoutError) {
      return jsonResponse(
        { error: "Unable to retrieve international payout status." },
        500,
      );
    }

    if (!payout) {
      return jsonResponse({ payout: null });
    }

    return jsonResponse({
      payout: {
        bankCountry: payout.bank_country,
        settlementCurrency: payout.settlement_currency,
        accountLast4: payout.account_last4,
        reviewStatus: payout.review_status,
        submittedAt: payout.submitted_at,
        reviewedAt: payout.reviewed_at,
      },
    });
  } catch {
    return jsonResponse(
      { error: "Unable to retrieve international payout status." },
      500,
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser();

    if (!user) {
      return jsonResponse({ error: "Authentication required." }, 401);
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

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonResponse({ error: "Invalid request data." }, 400);
    }

    const input = body as Record<string, unknown>;

    const beneficiaryName = readString(input.beneficiaryName, 160);
    const bankCountry = readString(input.bankCountry, 2)?.toUpperCase();
    const bankName = readString(input.bankName, 160);
    const bankBranch = readString(input.bankBranch, 120);
    const accountNumber = readString(input.accountNumber, 64);
    const swiftBic = readString(input.swiftBic, 11)?.toUpperCase();
    const bankAddress = readString(input.bankAddress, 300);
    const beneficiaryAddress = readString(input.beneficiaryAddress, 300);
    const settlementCurrency =
      readString(input.settlementCurrency, 3)?.toUpperCase();

    const rawIban = input.iban;
    let iban: string | null = null;

    if (rawIban !== undefined && rawIban !== null && rawIban !== "") {
      if (typeof rawIban !== "string") {
        return jsonResponse({ error: "Invalid IBAN." }, 400);
      }

      iban = rawIban.replace(/\s+/g, "").toUpperCase();

      if (!/^[A-Z0-9]{15,34}$/.test(iban)) {
        return jsonResponse({ error: "Invalid IBAN format." }, 400);
      }
    }

    if (
      !beneficiaryName ||
      !bankCountry ||
      !bankName ||
      !bankBranch ||
      !accountNumber ||
      !swiftBic ||
      !bankAddress ||
      !beneficiaryAddress ||
      !settlementCurrency
    ) {
      return jsonResponse(
        { error: "Complete all required international bank details." },
        400,
      );
    }

    if (!/^[A-Z]{2}$/.test(bankCountry)) {
      return jsonResponse(
        { error: "Bank country must be a two-letter ISO country code." },
        400,
      );
    }

    if (!/^[A-Z]{3}$/.test(settlementCurrency)) {
      return jsonResponse(
        { error: "Settlement currency must be a three-letter currency code." },
        400,
      );
    }

    if (!/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(swiftBic)) {
      return jsonResponse(
        { error: "Enter a valid 8- or 11-character SWIFT/BIC code." },
        400,
      );
    }

    if (!/^[A-Za-z0-9][A-Za-z0-9 .\/-]{3,63}$/.test(accountNumber)) {
      return jsonResponse(
        { error: "Account number contains unsupported characters or has an invalid length." },
        400,
      );
    }

    const accountDigits = accountNumber.replace(/\D/g, "");

    if (accountDigits.length < 4) {
      return jsonResponse(
        { error: "Account number must contain at least four digits." },
        400,
      );
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("marketplace_supplier_profiles")
      .select("id, business_name, verification_status")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return jsonResponse(
        { error: "Unable to verify supplier profile." },
        500,
      );
    }

    if (!profile) {
      return jsonResponse({ error: "Supplier profile not found." }, 404);
    }

    if (profile.verification_status !== "approved") {
      return jsonResponse(
        { error: "Your supplier profile must be approved before submitting international payout details." },
        403,
      );
    }

    const encrypted = encryptPayoutData({
      beneficiaryName,
      bankCountry,
      bankName,
      bankBranch,
      accountNumber,
      iban,
      swiftBic,
      bankAddress,
      beneficiaryAddress,
      settlementCurrency,
    });

    const actorLabel =
      typeof profile.business_name === "string"
        ? profile.business_name.slice(0, 120)
        : "Supplier";

    const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
      "submit_marketplace_supplier_international_payout",
      {
        p_supplier_id: user.id,
        p_encrypted_payload: encrypted.ciphertext,
        p_encryption_iv: encrypted.iv,
        p_encryption_auth_tag: encrypted.authTag,
        p_encryption_version: encrypted.version,
        p_bank_country: bankCountry,
        p_settlement_currency: settlementCurrency,
        p_account_last4: accountDigits.slice(-4),
        p_actor_label: actorLabel,
      },
    );

    if (rpcError) {
      console.error(
        "Supplier international payout submission failed:",
        rpcError.message,
      );

      const message = rpcError.message || "";

      if (
        message.includes("must be approved") ||
        message.includes("Supplier profile not found")
      ) {
        return jsonResponse({ error: "Supplier approval is required before submitting international payout details." }, 403);
      }

      if (message.includes("Invalid") || message.includes("Required")) {
        return jsonResponse({ error: "The submitted international payout details could not be accepted. Check the information and try again." }, 400);
      }

      return jsonResponse(
        { error: "Unable to save international payout details and audit record." },
        500,
      );
    }

    const result = rpcData as {
      success?: boolean;
      supplier_id?: string;
      review_status?: string;
      submitted_at?: string;
    } | null;

    if (
      !result ||
      result.success !== true ||
      result.supplier_id !== user.id ||
      result.review_status !== "pending" ||
      !result.submitted_at
    ) {
      console.error(
        "Supplier international payout RPC returned an unexpected result.",
      );

      return jsonResponse(
        { error: "The payout submission could not be confirmed." },
        500,
      );
    }

    return jsonResponse(
      {
        success: true,
        message: "International payout details submitted for admin review.",
        payout: {
          bankCountry,
          settlementCurrency,
          accountLast4: accountDigits.slice(-4),
          reviewStatus: result.review_status,
          submittedAt: result.submitted_at,
        },
      },
      201,
    );
  } catch {
    return jsonResponse(
      { error: "Unable to process international payout details." },
      500,
    );
  }
}