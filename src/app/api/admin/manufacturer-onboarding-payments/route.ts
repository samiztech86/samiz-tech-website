import "server-only";

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseServer } from "@/lib/supabase/server";
import { sendManufacturerOnboardingPaymentRequestEmail } from "@/lib/email/marketplace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AMOUNT_KOBO = 25_000_000;
const CURRENCY = "NGN";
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

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validEmail(value: string): boolean {
  return value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

type PaystackInitializeResult = {
  status?: boolean;
  message?: string;
  data?: {
    authorization_url?: string;
    reference?: string;
  };
};

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const enquiryId = request.nextUrl.searchParams.get("enquiryId")?.trim() ?? "";

    if (!isUuid(enquiryId)) {
      return respond({ error: "A valid contact enquiry reference is required." }, 400);
    }

    const { data: paymentRequest, error } = await supabaseServer
      .from("manufacturer_onboarding_payment_requests")
      .select(
        "id, contact_enquiry_id, customer_email, amount_kobo, currency, agreed_scope, agreed_terms, payment_status, paystack_reference, checkout_url, notification_status, notification_sent_at, paid_at, created_at, updated_at",
      )
      .eq("contact_enquiry_id", enquiryId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Manufacturer payment: payment request lookup failed.");
      return respond({ error: "Unable to load the manufacturer payment request." }, 500);
    }

    let receipt: {
      receipt_number: string;
      email_status: string;
    } | null = null;

    if (paymentRequest?.payment_status === "paid") {
      const { data: receiptRecord, error: receiptError } = await supabaseServer
        .from("manufacturer_onboarding_receipts")
        .select("receipt_number, email_status")
        .eq("payment_request_id", paymentRequest.id)
        .maybeSingle();

      if (receiptError) {
        console.error("Manufacturer payment: receipt status lookup unavailable.");
      } else {
        receipt = receiptRecord;
      }
    }

    return respond({
      paymentRequest: paymentRequest
        ? {
            ...paymentRequest,
            receipt_number: receipt?.receipt_number ?? null,
            receipt_email_status: receipt?.email_status ?? null,
          }
        : null,
    });
  } catch (error) {
    console.error(
      "Manufacturer payment lookup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to load the manufacturer payment request." }, 500);
  }
}
export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    if (
      !request.headers.get("content-type")
        ?.toLowerCase()
        .startsWith("application/json")
    ) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");

    if (Number.isFinite(contentLength) && contentLength > 10_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const rawBody = await request.text();

      if (new TextEncoder().encode(rawBody).byteLength > 10_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(rawBody);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const input = body as Record<string, unknown>;
    const enquiryId =
      typeof input.enquiryId === "string" ? input.enquiryId.trim() : "";
    const agreedScope =
      typeof input.agreedScope === "string" ? input.agreedScope.trim() : "";
    const agreedTerms =
      typeof input.agreedTerms === "string" ? input.agreedTerms.trim() : "";

    if (!isUuid(enquiryId)) {
      return respond({ error: "A valid contact enquiry reference is required." }, 400);
    }

    if (input.agreementConfirmed !== true) {
      return respond({
        error: "Confirm that the manufacturer and Samiz have agreed to the onboarding scope and terms.",
      }, 400);
    }

    if (agreedScope.length < 10 || agreedScope.length > 3000) {
      return respond({ error: "Agreed scope must be between 10 and 3,000 characters." }, 400);
    }

    if (agreedTerms.length < 10 || agreedTerms.length > 3000) {
      return respond({ error: "Agreed terms must be between 10 and 3,000 characters." }, 400);
    }

    const { data: enquiry, error: enquiryError } = await supabaseServer
      .from("contact_enquiries")
      .select("id, full_name, company, email, service")
      .eq("id", enquiryId)
      .maybeSingle();

    if (enquiryError) {
      console.error("Manufacturer payment: enquiry lookup failed.");
      return respond({ error: "Unable to verify the selected enquiry." }, 500);
    }

    if (!enquiry) {
      return respond({ error: "Contact enquiry not found." }, 404);
    }

    if (enquiry.service !== "Manufacturer Partnership") {
      return respond({
        error: "Payment requests are available only for Manufacturer Partnership enquiries.",
      }, 403);
    }

    const customerEmail =
      typeof enquiry.email === "string" ? enquiry.email.trim() : "";

    if (!validEmail(customerEmail)) {
      return respond({
        error: "This enquiry does not have a valid customer email address.",
      }, 400);
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!secretKey || !configuredAppUrl) {
      console.error("Manufacturer payment: required payment configuration is missing.");
      return respond({ error: "Manufacturer payments are not configured." }, 500);
    }

    let appUrl: URL;

    try {
      appUrl = new URL(configuredAppUrl);
    } catch {
      return respond({ error: "Payment application URL configuration is invalid." }, 500);
    }

    const localHost =
      appUrl.hostname === "localhost" || appUrl.hostname === "127.0.0.1";

    if (
      appUrl.username ||
      appUrl.password ||
      (appUrl.protocol !== "https:" && !(localHost && appUrl.protocol === "http:"))
    ) {
      return respond({ error: "Payment application URL configuration is invalid." }, 500);
    }

    const reference = `samiz-mfr-${Date.now()}-${randomUUID()}`;

    const { data: paymentRequest, error: insertError } = await supabaseServer
      .from("manufacturer_onboarding_payment_requests")
      .insert({
        contact_enquiry_id: enquiry.id,
        customer_email: customerEmail,
        amount_kobo: AMOUNT_KOBO,
        currency: CURRENCY,
        agreed_scope: agreedScope,
        agreed_terms: agreedTerms,
        agreement_confirmed_at: new Date().toISOString(),
        payment_status: "pending",
        paystack_reference: reference,
        notification_status: "pending",
      })
      .select("id, contact_enquiry_id, amount_kobo, currency, payment_status, paystack_reference")
      .single();

    if (insertError || !paymentRequest) {
      if (insertError?.code === "23505") {
        return respond({
          error: "An active or completed manufacturer payment request already exists for this enquiry. Review its existing payment status before proceeding.",
        }, 409);
      }

      console.error("Manufacturer payment: payment request creation failed.");
      return respond({ error: "Unable to create the manufacturer payment request." }, 500);
    }

    const callbackUrl = new URL(
      "/marketplace/manufacturer-partnership/payment/callback",
      appUrl,
    ).toString();

    let gatewayResponse: Response;

    try {
      gatewayResponse = await fetch(
        "https://api.paystack.co/transaction/initialize",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/json",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({
            email: customerEmail,
            amount: AMOUNT_KOBO,
            currency: CURRENCY,
            reference,
            callback_url: callbackUrl,
            metadata: {
              product: PRODUCT,
              payment_request_id: paymentRequest.id,
              contact_enquiry_id: enquiry.id,
            },
          }),
        },
      );
    } catch {
      console.error("Manufacturer payment: Paystack initialization outcome is uncertain.");
      return respond({
        error: "Paystack initialization could not be confirmed. Do not create another request; reconcile this reference first.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: "pending",
        reconciliationRequired: true,
      }, 502);
    }

    let gatewayResult: PaystackInitializeResult | null = null;

    try {
      gatewayResult = await gatewayResponse.json() as PaystackInitializeResult;
    } catch {
      // An unreadable response is not proof that Paystack rejected the transaction.
    }

    if (gatewayResult?.status === false) {
      const { error: updateError } = await supabaseServer
        .from("manufacturer_onboarding_payment_requests")
        .update({
          payment_status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentRequest.id)
        .eq("payment_status", "pending");

      if (updateError) {
        console.error("Manufacturer payment: Paystack rejection could not be recorded.");
      }

      return respond({
        error: "Paystack rejected payment initialization.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: updateError ? "pending" : "failed",
      }, 502);
    }

    const authorizationUrl = gatewayResult?.data?.authorization_url;
    const returnedReference = gatewayResult?.data?.reference;

    if (
      !gatewayResponse.ok ||
      gatewayResult?.status !== true ||
      returnedReference !== reference ||
      typeof authorizationUrl !== "string"
    ) {
      console.error("Manufacturer payment: Paystack initialization needs reconciliation.");
      return respond({
        error: "Paystack initialization could not be confirmed. Do not create another request; reconcile this reference first.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: "pending",
        reconciliationRequired: true,
      }, 502);
    }

    let checkoutUrl: URL;

    try {
      checkoutUrl = new URL(authorizationUrl);
    } catch {
      return respond({
        error: "Paystack returned an invalid checkout URL. This request requires reconciliation.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: "pending",
        reconciliationRequired: true,
      }, 502);
    }

    if (
      checkoutUrl.protocol !== "https:" ||
      checkoutUrl.hostname !== "checkout.paystack.com" ||
      checkoutUrl.username ||
      checkoutUrl.password
    ) {
      return respond({
        error: "Paystack returned an untrusted checkout URL. This request requires reconciliation.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: "pending",
        reconciliationRequired: true,
      }, 502);
    }

    const { error: checkoutUpdateError } = await supabaseServer
      .from("manufacturer_onboarding_payment_requests")
      .update({
        checkout_url: checkoutUrl.toString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", paymentRequest.id)
      .eq("payment_status", "pending");

    if (checkoutUpdateError) {
      console.error("Manufacturer payment: checkout URL could not be stored.");
      return respond({
        error: "Paystack initialized the payment, but the checkout URL could not be stored. Reconciliation is required.",
        paymentRequestId: paymentRequest.id,
        reference,
        paymentStatus: "pending",
        reconciliationRequired: true,
      }, 500);
    }

    const { data: claimRows, error: claimError } = await supabaseServer.rpc(
      "claim_manufacturer_onboarding_payment_notification",
      { p_payment_request_id: paymentRequest.id },
    );

    const claim = Array.isArray(claimRows) ? claimRows[0] : null;

    if (
      claimError ||
      !claim ||
      claim.id !== paymentRequest.id ||
      typeof claim.claimed_at !== "string"
    ) {
      console.error("Manufacturer payment: initial notification claim could not be obtained.");
      return respond({
        success: true,
        paymentRequestId: paymentRequest.id,
        reference,
        amountKobo: AMOUNT_KOBO,
        currency: CURRENCY,
        paymentStatus: "pending",
        notificationStatus: "pending",
        checkoutUrl: checkoutUrl.toString(),
        message: "Payment request created. The payment email was not sent; use the admin retry action.",
      });
    }

    const claimedAt = claim.claimed_at;
    let emailSent = false;

    try {
      const emailResult = await sendManufacturerOnboardingPaymentRequestEmail({
        recipient: customerEmail,
        customerName: enquiry.full_name,
        companyName: enquiry.company || "Not provided",
        agreedScope,
        agreedTerms,
        checkoutUrl: checkoutUrl.toString(),
        reference,
      });

      emailSent = emailResult.success;
    } catch {
      console.error("Manufacturer payment: initial notification send failed.");
    }

    const notificationStatus = emailSent ? "sent" : "failed";

    const {
      data: notificationUpdate,
      error: notificationUpdateError,
    } = await supabaseServer
      .from("manufacturer_onboarding_payment_requests")
      .update({
        notification_status: notificationStatus,
        notification_sent_at: emailSent ? new Date().toISOString() : null,
        notification_claimed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", paymentRequest.id)
      .eq("payment_status", "pending")
      .eq("notification_status", "sending")
      .eq("notification_claimed_at", claimedAt)
      .select("id")
      .maybeSingle();

    if (notificationUpdateError || !notificationUpdate) {
      console.error("Manufacturer payment: notification result could not be confirmed.");
    }

    return respond({
      success: true,
      paymentRequestId: paymentRequest.id,
      reference,
      amountKobo: AMOUNT_KOBO,
      currency: CURRENCY,
      paymentStatus: "pending",
      notificationStatus: notificationUpdateError || !notificationUpdate
        ? "unknown"
        : notificationStatus,
      checkoutUrl: checkoutUrl.toString(),
      message: notificationUpdateError || !notificationUpdate
        ? "Payment request created, but the email result could not be confirmed in the database. Check its notification status before retrying."
        : emailSent
          ? "Payment request created and checkout instructions submitted to the manufacturer's email address."
          : "Payment request created, but the email could not be sent. Use the admin retry action after checking the email configuration.",
    });
  } catch (error) {
    console.error(
      "Manufacturer payment request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to create the manufacturer payment request." }, 500);
  }
}
