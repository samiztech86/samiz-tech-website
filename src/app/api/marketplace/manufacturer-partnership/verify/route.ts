import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { processManufacturerOnboardingReceipt } from "@/lib/receipts/manufacturer-onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXPECTED_AMOUNT_KOBO = 25_000_000;
const EXPECTED_CURRENCY = "NGN";
const PRODUCT = "samiz-manufacturer-onboarding";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
    },
  });
}

type PaystackVerificationResult = {
  status?: boolean;
  message?: string;
  data?: {
    id?: number;
    status?: string;
    reference?: string;
    amount?: number;
    currency?: string;
    paid_at?: string | null;
    metadata?: {
      product?: string;
      payment_request_id?: string;
      contact_enquiry_id?: string;
    } | null;
  };
};

function validReference(value: string): boolean {
  return value.length <= 200 &&
    /^samiz-mfr-[0-9]{10,}-[0-9a-f-]{36}$/i.test(value);
}

function paidAt(value: string | null | undefined): string {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : new Date().toISOString();
}

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("origin") !== request.nextUrl.origin) {
      return respond({ error: "Cross-origin request rejected." }, 403);
    }

    if (
      !request.headers.get("content-type")
        ?.toLowerCase()
        .startsWith("application/json")
    ) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");

    if (Number.isFinite(contentLength) && contentLength > 2_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const rawBody = await request.text();

      if (new TextEncoder().encode(rawBody).byteLength > 2_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(rawBody);
    } catch {
      return respond({ error: "A valid JSON body is required." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid verification request." }, 400);
    }

    const reference =
      typeof (body as Record<string, unknown>).reference === "string"
        ? ((body as Record<string, unknown>).reference as string).trim()
        : "";

    if (!validReference(reference)) {
      return respond({ error: "Invalid manufacturer payment reference." }, 400);
    }

    const { data: paymentRequest, error: lookupError } =
      await supabaseServer
        .from("manufacturer_onboarding_payment_requests")
        .select(
          "id, contact_enquiry_id, amount_kobo, currency, payment_status, paystack_reference, paystack_transaction_id, paid_at",
        )
        .eq("paystack_reference", reference)
        .maybeSingle();

    if (lookupError) {
      console.error("Manufacturer verification: payment lookup failed.");
      return respond({ error: "Unable to locate the payment request." }, 500);
    }

    if (!paymentRequest) {
      return respond({ error: "Manufacturer payment reference not found." }, 404);
    }

    if (
      Number(paymentRequest.amount_kobo) !== EXPECTED_AMOUNT_KOBO ||
      paymentRequest.currency !== EXPECTED_CURRENCY
    ) {
      console.error("Manufacturer verification: stored payment configuration mismatch.");
      return respond({
        error: "The stored payment request requires support review.",
        verified: false,
        reference,
      }, 409);
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!secretKey) {
      console.error("Manufacturer verification: Paystack configuration missing.");
      return respond({ error: "Payment verification is not configured." }, 500);
    }

    let gatewayResponse: Response;

    try {
      gatewayResponse = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
        },
      );
    } catch {
      console.error("Manufacturer verification: Paystack request failed.");
      return respond({
        error: "We could not reach Paystack. Please retry verification later.",
        verified: false,
        reference,
      }, 502);
    }

    let gatewayResult: PaystackVerificationResult;

    try {
      gatewayResult = await gatewayResponse.json() as PaystackVerificationResult;
    } catch {
      return respond({
        error: "Paystack returned an unreadable verification response.",
        verified: false,
        reference,
      }, 502);
    }

    if (!gatewayResponse.ok || gatewayResult.status !== true) {
      return respond({
        error: "Paystack could not confirm this transaction.",
        verified: false,
        reference,
      }, 502);
    }

    const transaction = gatewayResult.data;

    if (!transaction) {
      return respond({
        error: "Paystack returned no transaction data.",
        verified: false,
        reference,
      }, 502);
    }

    if (transaction.status !== "success") {
      return respond({
        success: true,
        verified: false,
        paymentStatus: paymentRequest.payment_status,
        transactionStatus: transaction.status ?? "unknown",
        reference,
        message: "Payment has not yet been confirmed by Paystack.",
      });
    }

    const metadata = transaction.metadata;

    if (
      transaction.reference !== reference ||
      !Number.isSafeInteger(transaction.id) ||
      Number(transaction.id) <= 0 ||
      !Number.isSafeInteger(transaction.amount) ||
      Number(transaction.amount) !== EXPECTED_AMOUNT_KOBO ||
      transaction.currency !== EXPECTED_CURRENCY ||
      metadata?.product !== PRODUCT ||
      metadata.payment_request_id !== paymentRequest.id ||
      metadata.contact_enquiry_id !== paymentRequest.contact_enquiry_id
    ) {
      console.error(
        "Manufacturer verification: Paystack transaction did not match the stored payment request.",
      );

      return respond({
        error: "Payment details could not be matched to this request. Contact Samiz support with your reference.",
        verified: false,
        reference,
      }, 409);
    }

    if (paymentRequest.payment_status === "paid") {
      if (Number(paymentRequest.paystack_transaction_id) !== transaction.id) {
        console.error("Manufacturer verification: paid transaction ID mismatch.");

        return respond({
          error: "This payment is marked paid, but requires support review.",
          verified: false,
          reference,
        }, 409);
      }

      const receiptDelivery =
        await processManufacturerOnboardingReceipt(paymentRequest.id);

      return respond({
        success: true,
        verified: true,
        paymentRequestId: paymentRequest.id,
        paymentStatus: "paid",
        reference,
        paidAt: paymentRequest.paid_at,
        receiptNumber: receiptDelivery.receiptNumber,
        receiptEmailStatus: receiptDelivery.emailStatus,
        message: "Payment confirmed. Manufacturer onboarding remains subject to Samiz review and approval.",
      });
    }

    if (paymentRequest.payment_status !== "pending") {
      return respond({
        error: "This payment request requires support review before it can be updated.",
        verified: false,
        paymentStatus: paymentRequest.payment_status,
        reference,
      }, 409);
    }

    const confirmedAt = paidAt(transaction.paid_at);

    const { data: updatedRequest, error: updateError } =
      await supabaseServer
        .from("manufacturer_onboarding_payment_requests")
        .update({
          payment_status: "paid",
          paystack_transaction_id: transaction.id,
          paid_at: confirmedAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentRequest.id)
        .eq("paystack_reference", reference)
        .eq("payment_status", "pending")
        .select("id, payment_status, paystack_transaction_id, paid_at")
        .maybeSingle();

    if (updateError) {
      console.error("Manufacturer verification: verified payment could not be recorded.");
      return respond({
        error: "Payment was verified, but the payment record could not be updated. Contact Samiz support with your reference.",
        verified: true,
        reference,
      }, 500);
    }

    if (!updatedRequest) {
      const { data: latestRequest, error: latestError } =
        await supabaseServer
          .from("manufacturer_onboarding_payment_requests")
          .select("id, payment_status, paystack_transaction_id, paid_at")
          .eq("id", paymentRequest.id)
          .eq("paystack_reference", reference)
          .maybeSingle();

      if (
        latestError ||
        !latestRequest ||
        latestRequest.payment_status !== "paid" ||
        Number(latestRequest.paystack_transaction_id) !== transaction.id
      ) {
        console.error("Manufacturer verification: concurrent payment update requires reconciliation.");

        return respond({
          error: "Payment was verified, but its record requires support review.",
          verified: true,
          reference,
        }, 500);
      }

      const receiptDelivery =
        await processManufacturerOnboardingReceipt(latestRequest.id);

      return respond({
        success: true,
        verified: true,
        paymentRequestId: latestRequest.id,
        paymentStatus: "paid",
        reference,
        paidAt: latestRequest.paid_at,
        receiptNumber: receiptDelivery.receiptNumber,
        receiptEmailStatus: receiptDelivery.emailStatus,
        message: "Payment confirmed. Manufacturer onboarding remains subject to Samiz review and approval.",
      });
    }

    const receiptDelivery =
      await processManufacturerOnboardingReceipt(updatedRequest.id);

    return respond({
      success: true,
      verified: true,
      paymentRequestId: updatedRequest.id,
      paymentStatus: "paid",
      reference,
      paidAt: updatedRequest.paid_at,
      receiptNumber: receiptDelivery.receiptNumber,
      receiptEmailStatus: receiptDelivery.emailStatus,
      message: "Payment confirmed. Manufacturer onboarding remains subject to Samiz review and approval.",
    });
  } catch {
    console.error("Unexpected manufacturer payment verification failure.");
    return respond({ error: "Unable to verify the manufacturer payment." }, 500);
  }
}
