import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export type PaystackEnvironment = "test" | "live";

export type ResolvedPayoutRoute =
  | {
      payoutMethod: "paystack_subaccount";
      paystackSubaccountCode: string;
      paystackEnvironment: PaystackEnvironment;
    }
  | {
      payoutMethod: "international_bank";
      paystackSubaccountCode: null;
      paystackEnvironment: PaystackEnvironment;
    };

export type PayoutRoutingFailure =
  | "paystack_environment_invalid"
  | "supplier_lookup_failed"
  | "supplier_not_found"
  | "supplier_not_approved"
  | "payout_not_configured"
  | "paystack_subaccount_inactive"
  | "paystack_subaccount_invalid"
  | "international_beneficiary_lookup_failed"
  | "international_beneficiary_not_approved";

export type PayoutRoutingResult =
  | {
      ok: true;
      route: ResolvedPayoutRoute;
    }
  | {
      ok: false;
      reason: PayoutRoutingFailure;
    };

function getPaystackEnvironment():
  | PaystackEnvironment
  | null {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (secretKey?.startsWith("sk_test_")) {
    return "test";
  }

  if (secretKey?.startsWith("sk_live_")) {
    return "live";
  }

  return null;
}

export async function resolveSupplierPayoutRoute(
  supabase: SupabaseClient,
  supplierId: string,
): Promise<PayoutRoutingResult> {
  const paystackEnvironment = getPaystackEnvironment();

  if (!paystackEnvironment) {
    return {
      ok: false,
      reason: "paystack_environment_invalid",
    };
  }

  const { data: supplier, error: supplierError } =
    await supabase
      .from("marketplace_supplier_profiles")
      .select(
        "id, verification_status, payout_method, payout_status, payout_subaccount_code, payout_subaccount_code_test",
      )
      .eq("id", supplierId)
      .maybeSingle();

  if (supplierError) {
    return {
      ok: false,
      reason: "supplier_lookup_failed",
    };
  }

  if (!supplier) {
    return {
      ok: false,
      reason: "supplier_not_found",
    };
  }

  if (supplier.verification_status !== "approved") {
    return {
      ok: false,
      reason: "supplier_not_approved",
    };
  }

  if (supplier.payout_method === "paystack_subaccount") {
    if (supplier.payout_status !== "active") {
      return {
        ok: false,
        reason: "paystack_subaccount_inactive",
      };
    }

    const subaccountCode =
      paystackEnvironment === "test"
        ? supplier.payout_subaccount_code_test
        : supplier.payout_subaccount_code;

    if (
      typeof subaccountCode !== "string" ||
      !/^ACCT_[A-Za-z0-9]+$/.test(subaccountCode)
    ) {
      return {
        ok: false,
        reason: "paystack_subaccount_invalid",
      };
    }

    return {
      ok: true,
      route: {
        payoutMethod: "paystack_subaccount",
        paystackSubaccountCode: subaccountCode,
        paystackEnvironment,
      },
    };
  }

  if (supplier.payout_method === "international_bank") {
    const { data: internationalPayout, error: internationalError } =
      await supabase
        .from("marketplace_supplier_international_payouts")
        .select("review_status")
        .eq("supplier_id", supplierId)
        .maybeSingle();

    if (internationalError) {
      return {
        ok: false,
        reason: "international_beneficiary_lookup_failed",
      };
    }

    if (internationalPayout?.review_status !== "approved") {
      return {
        ok: false,
        reason: "international_beneficiary_not_approved",
      };
    }

    return {
      ok: true,
      route: {
        payoutMethod: "international_bank",
        paystackSubaccountCode: null,
        paystackEnvironment,
      },
    };
  }

  return {
    ok: false,
    reason: "payout_not_configured",
  };
}