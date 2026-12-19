import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { sendMarketplaceEventNotifications } from "@/lib/email/marketplace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

type PaystackVerification = {
  status?: boolean;
  message?: string;
  data?: {
    id?: number;
    status?: string;
    reference?: string;
    amount?: number;
    currency?: string;
    paid_at?: string | null;
    customer?: {
      email?: string;
    };
  };
};

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");

    if (origin && origin !== request.nextUrl.origin) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .includes("application/json")
    ) {
      return respond(
        { error: "Content-Type must be application/json." },
        415,
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return respond(
        { error: "A valid JSON request body is required." },
        400,
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid verification request." }, 400);
    }

    const input = body as Record<string, unknown>;
    const reference =
      typeof input.reference === "string"
        ? input.reference.trim()
        : "";

    if (
      !/^samiz-mkt-\d+-[0-9a-f-]{36}$/i.test(reference)
    ) {
      return respond(
        { error: "A valid marketplace payment reference is required." },
        400,
      );
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!secretKey) {
      console.error(
        "Marketplace verification: Paystack is not configured.",
      );
      return respond(
        { error: "Payment verification is not configured." },
        500,
      );
    }

    const { data: order, error: orderError } =
      await supabaseServer
        .from("marketplace_orders")
        .select(
          "id, product_id, supplier_id, quantity, subtotal_kobo, currency, customer_email, payment_status, paystack_reference, paystack_transaction_id, paid_at",
        )
        .eq("paystack_reference", reference)
        .maybeSingle();

    if (orderError) {
      console.error(
        "Marketplace verification: order lookup failed.",
      );
      return respond(
        { error: "Unable to retrieve this marketplace order." },
        500,
      );
    }

    if (!order) {
      return respond(
        { error: "No marketplace order matches this reference." },
        404,
      );
    }

    let gatewayResponse: Response;

    try {
      gatewayResponse = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${secretKey}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(20000),
        },
      );
    } catch {
      console.error(
        "Marketplace verification: Paystack request failed.",
      );
      return respond(
        {
          error:
            "Payment verification is temporarily unavailable. Please try again.",
        },
        502,
      );
    }

    let verification: PaystackVerification | null = null;

    try {
      verification =
        (await gatewayResponse.json()) as PaystackVerification;
    } catch {
      console.error(
        "Marketplace verification: invalid Paystack response.",
      );
      return respond(
        { error: "Unable to verify the payment at this time." },
        502,
      );
    }

    const transaction = verification?.data;

    if (
      !gatewayResponse.ok ||
      verification?.status !== true ||
      !transaction
    ) {
      return respond(
        {
          error:
            "Paystack has not confirmed this payment. If you have paid, please try verification again.",
          verified: false,
        },
        402,
      );
    }

    if (
      transaction.status !== "success" ||
      transaction.reference !== order.paystack_reference ||
      transaction.amount !== Number(order.subtotal_kobo) ||
      transaction.currency !== order.currency ||
      typeof transaction.id !== "number" ||
      !Number.isSafeInteger(transaction.id) ||
      transaction.id <= 0 ||
      typeof transaction.customer?.email !== "string" ||
      transaction.customer.email.trim().toLowerCase() !==
        order.customer_email.trim().toLowerCase()
    ) {
      console.error(
        "Marketplace verification: transaction did not match the stored order.",
      );

      return respond(
        {
          error:
            "The transaction could not be matched to this order. Please contact Samiz support with your payment reference.",
          verified: false,
        },
        409,
      );
    }

    // Only pending orders can transition automatically to paid.
    // Failed, cancelled or refunded orders require reconciliation.
    if (order.payment_status !== "pending" && order.payment_status !== "paid") {
      return respond(
        {
          error:
            "This order is not eligible for automatic payment confirmation. Please contact Samiz support.",
          paymentStatus: order.payment_status,
        },
        409,
      );
    }

    const paidAt =
      transaction.paid_at &&
      Number.isFinite(Date.parse(transaction.paid_at))
        ? new Date(transaction.paid_at).toISOString()
        : new Date().toISOString();

    const {
      data: confirmationData,
      error: confirmationError,
    } = await supabaseServer.rpc(
      "confirm_marketplace_order_payment_and_create_payable",
      {
        p_order_id: order.id,
        p_reference: reference,
        p_transaction_id: transaction.id,
        p_amount_kobo: transaction.amount,
        p_currency: transaction.currency,
        p_paid_at: paidAt,
      },
    );

    if (confirmationError) {
      console.error(
        "Marketplace verification: atomic payment confirmation failed.",
        confirmationError.message,
      );

      return respond(
        {
          error:
            "Payment was verified by Paystack, but the order confirmation requires support review. Please contact Samiz support with your payment reference.",
          verified: true,
          reference,
        },
        500,
      );
    }

    if (
      !Array.isArray(confirmationData) ||
      confirmationData.length !== 1
    ) {
      console.error(
        "Marketplace verification: atomic confirmation returned an unexpected result.",
      );

      return respond(
        {
          error:
            "Payment was verified, but the final order confirmation requires support review.",
          verified: true,
          reference,
        },
        500,
      );
    }

    const confirmation = confirmationData[0];
    const confirmedTransactionId = Number(
      confirmation.result_transaction_id,
    );
    const confirmedPaidAt = confirmation.result_paid_at;

    if (
      confirmation.result_order_id !== order.id ||
      confirmation.result_payment_status !== "paid" ||
      confirmedTransactionId !== transaction.id ||
      typeof confirmedPaidAt !== "string" ||
      !Number.isFinite(Date.parse(confirmedPaidAt)) ||
      typeof confirmation.payment_transitioned !== "boolean" ||
      typeof confirmation.payable_created !== "boolean" ||
      !(
        confirmation.result_payable_id === null ||
        typeof confirmation.result_payable_id === "string"
      ) ||
      (confirmation.payable_created &&
        !confirmation.result_payable_id)
    ) {
      console.error(
        "Marketplace verification: atomic confirmation result failed validation.",
      );

      return respond(
        {
          error:
            "Payment was verified, but the final order confirmation requires support review.",
          verified: true,
          reference,
        },
        500,
      );
    }

    const paymentTransitioned = confirmation.payment_transitioned;

    const updatedOrder = {
      id: confirmation.result_order_id,
      payment_status: confirmation.result_payment_status,
      paystack_transaction_id: confirmedTransactionId,
      paid_at: confirmedPaidAt,
      subtotal_kobo: order.subtotal_kobo,
      currency: order.currency,
    };

    // Notify only after this request successfully changes pending -> paid.
    // Already-paid retries and concurrent updates return through earlier branches.
    if (paymentTransitioned) {
    try {
      const [
        { data: product, error: productLookupError },
        { data: supplierAuthData, error: supplierAuthError },
      ] = await Promise.all([
        supabaseServer
          .from("marketplace_products")
          .select("id, name")
          .eq("id", order.product_id)
          .maybeSingle(),
        supabaseServer.auth.admin.getUserById(order.supplier_id),
      ]);

      if (productLookupError) {
        console.error(
          "Payment saved, but marketplace product lookup failed.",
          productLookupError.message,
        );
      }

      if (supplierAuthError) {
        console.error(
          "Payment saved, but supplier email lookup failed.",
          supplierAuthError.message,
        );
      }

      const productName = product?.name || "Marketplace product";
      const supplierEmail = supplierAuthData.user?.email;
      const amountKobo = Number(updatedOrder.subtotal_kobo);
      const amount = Number.isFinite(amountKobo)
        ? (amountKobo / 100).toLocaleString("en-NG", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : "Amount unavailable";

      const notification = await sendMarketplaceEventNotifications({
        recipientEmails: [order.customer_email, supplierEmail],
        subject: `Payment confirmed: ${productName}`,
        adminSubject: "Marketplace admin alert: payment confirmed",
        lines: [
          "Paystack payment verification succeeded and the marketplace order is now marked paid.",
          "",
          `Order ID: ${updatedOrder.id}`,
          `Product: ${productName}`,
          `Buyer email: ${order.customer_email}`,
          `Supplier ID: ${order.supplier_id}`,
          `Supplier email: ${supplierEmail || "Not available"}`,
          `Quantity: ${order.quantity}`,
          `Payment reference: ${reference}`,
          `Paystack transaction ID: ${transaction.id}`,
          `Amount paid: ${updatedOrder.currency} ${amount}`,
          `Payment status: ${updatedOrder.payment_status}`,
          `Paid at: ${updatedOrder.paid_at || paidAt}`,
          "",
          "The payment is confirmed. The supplier should review the order in the Samiz Tech marketplace and proceed with fulfilment.",
        ],
      });

      if (!notification.success) {
        console.error(
          "Payment saved, but payment notification delivery failed:",
          notification.error,
        );
      }
    } catch (notificationError) {
      console.error(
        "Payment saved, but payment notifications could not be processed.",
        notificationError instanceof Error
          ? notificationError.message
          : "Unknown notification error.",
      );
    }
    }
    return respond({
      success: true,
      verified: true,
      orderId: updatedOrder.id,
      paymentStatus: "paid",
      reference,
      amountKobo: Number(updatedOrder.subtotal_kobo),
      currency: updatedOrder.currency,
      paidAt: updatedOrder.paid_at,
    });
  } catch {
    console.error(
      "Unexpected marketplace payment verification error.",
    );
    return respond(
      { error: "Unable to verify the marketplace payment." },
      500,
    );
  }
}
