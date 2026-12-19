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

    const { data: payables, error: payableError } = await supabaseAdmin
      .from("marketplace_supplier_payables")
      .select(
        "id, order_id, supplier_id, source_currency, gross_subtotal_kobo, samiz_commission_kobo, supplier_amount_kobo, status, merchant_settlement_reference, merchant_settlement_confirmed_at, merchant_settlement_confirmed_by, available_at, paid_at, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (payableError) {
      console.error("[admin/payables/queue] Payables query failed:", {
        code: payableError.code,
        message: payableError.message,
        details: payableError.details,
        hint: payableError.hint,
      });

      return jsonResponse(
        { error: "Unable to load supplier payables." },
        500,
      );
    }

    const records = payables ?? [];

    if (records.length === 0) {
      return jsonResponse({ records: [] });
    }

    const supplierIds = [
      ...new Set(records.map((payable) => payable.supplier_id)),
    ];

    const orderIds = [
      ...new Set(records.map((payable) => payable.order_id)),
    ];

    const [
      { data: profiles, error: profileError },
      { data: orders, error: orderError },
    ] = await Promise.all([
      supabaseAdmin
        .from("marketplace_supplier_profiles")
        .select("id, business_name, contact_name, contact_email")
        .in("id", supplierIds),

      supabaseAdmin
        .from("marketplace_orders")
        .select("id, product_name, paystack_reference, created_at, payment_status")
        .in("id", orderIds),
    ]);

    if (profileError || orderError) {
      return jsonResponse(
        { error: "Unable to load supplier or order information." },
        500,
      );
    }

    const profileById = new Map(
      (profiles ?? []).map((profile) => [profile.id, profile]),
    );

    const orderById = new Map(
      (orders ?? []).map((order) => [order.id, order]),
    );

    const queueRecords = records.map((payable) => {
      const profile = profileById.get(payable.supplier_id);
      const order = orderById.get(payable.order_id);

      return {
        ...payable,
        supplier: {
          id: profile?.id ?? payable.supplier_id,
          business_name: profile?.business_name ?? "Supplier",
          contact_name: profile?.contact_name ?? null,
          contact_email: profile?.contact_email ?? null,
        },
        order: {
          id: order?.id ?? payable.order_id,
          product_name: order?.product_name ?? null,
          paystack_reference: order?.paystack_reference ?? null,
          created_at: order?.created_at ?? null,
          payment_status: order?.payment_status ?? null,
        },
      };
    });

    return jsonResponse({ records: queueRecords });
  } catch {
    return jsonResponse(
      { error: "Unable to process the supplier payables queue." },
      500,
    );
  }
}