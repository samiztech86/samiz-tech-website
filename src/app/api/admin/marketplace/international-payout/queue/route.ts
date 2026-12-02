import "server-only";

import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return jsonResponse(
        { error: "Admin authentication required." },
        401,
      );
    }

    const { data: payouts, error: payoutError } = await supabaseAdmin
      .from("marketplace_supplier_international_payouts")
      .select(
        "supplier_id, bank_country, settlement_currency, account_last4, review_status, submitted_at, reviewed_at, admin_note",
      )
      .order("submitted_at", { ascending: false })
      .limit(100);

    if (payoutError) {
      return jsonResponse(
        { error: "Unable to load international payout queue." },
        500,
      );
    }

    const supplierIds = (payouts ?? []).map(
      (payout) => payout.supplier_id,
    );

    if (supplierIds.length === 0) {
      return jsonResponse({ records: [] });
    }

    const { data: profiles, error: profileError } = await supabaseAdmin
      .from("marketplace_supplier_profiles")
      .select("id, business_name, contact_name, contact_email")
      .in("id", supplierIds);

    if (profileError) {
      return jsonResponse(
        { error: "Unable to load supplier information." },
        500,
      );
    }

    const profileById = new Map(
      (profiles ?? []).map((profile) => [profile.id, profile]),
    );

    const records = (payouts ?? []).map((payout) => {
      const profile = profileById.get(payout.supplier_id);

      return {
        supplierId: payout.supplier_id,
        businessName: profile?.business_name ?? "Supplier",
        contactName: profile?.contact_name ?? null,
        contactEmail: profile?.contact_email ?? null,
        bankCountry: payout.bank_country,
        settlementCurrency: payout.settlement_currency,
        accountLast4: payout.account_last4,
        reviewStatus: payout.review_status,
        submittedAt: payout.submitted_at,
        reviewedAt: payout.reviewed_at,
        adminNote: payout.admin_note,
      };
    });

    return jsonResponse({ records });
  } catch {
    return jsonResponse(
      { error: "Unable to process the international payout queue." },
      500,
    );
  }
}