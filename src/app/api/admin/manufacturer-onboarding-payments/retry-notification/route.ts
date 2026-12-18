import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseServer } from "@/lib/supabase/server";
import { sendManufacturerOnboardingPaymentRequestEmail } from "@/lib/email/marketplace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validEmail(value: string): boolean {
  return value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function releaseClaim(
  paymentRequestId: string,
  claimedAt: string,
  status: "sent" | "failed",
) {
  const sent = status === "sent";

  return supabaseServer
    .from("manufacturer_onboarding_payment_requests")
    .update({
      notification_status: status,
      notification_sent_at: sent ? new Date().toISOString() : null,
      notification_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", paymentRequestId)
    .eq("payment_status", "pending")
    .eq("notification_status", "sending")
    .eq("notification_claimed_at", claimedAt)
    .select("id")
    .maybeSingle();
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Admin authentication required." }, 401);
    }

    if (request.headers.get("origin") !== request.nextUrl.origin) {
      return respond({ error: "Cross-origin request rejected." }, 403);
    }

    if (
      !request.headers.get("content-type")
        ?.toLowerCase()
        .includes("application/json")
    ) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const contentLength = Number(
      request.headers.get("content-length") ?? "0",
    );

    if (Number.isFinite(contentLength) && contentLength > 2048) {
      return respond({ error: "Request body is too large." }, 413);
    }

    let parsed: unknown;

    try {
      const rawBody = await request.text();

      if (new TextEncoder().encode(rawBody).byteLength > 2048) {
        return respond({ error: "Request body is too large." }, 413);
      }

      parsed = JSON.parse(rawBody);
    } catch {
      return respond({ error: "A valid JSON body is required." }, 400);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return respond({ error: "Invalid notification retry request." }, 400);
    }

    const body = parsed as Record<string, unknown>;
    const paymentRequestId =
      typeof body.paymentRequestId === "string"
        ? body.paymentRequestId.trim()
        : "";

    if (!isUuid(paymentRequestId)) {
      return respond({ error: "A valid payment request ID is required." }, 400);
    }

    const { data: claimRows, error: claimError } = await supabaseServer.rpc(
      "claim_manufacturer_onboarding_payment_notification",
      { p_payment_request_id: paymentRequestId },
    );

    if (claimError) {
      console.error("Manufacturer payment notification: claim failed.");
      return respond({
        error: "Unable to claim the payment notification for retry.",
      }, 500);
    }

    const claim = Array.isArray(claimRows) ? claimRows[0] : null;

    if (
      !claim ||
      claim.id !== paymentRequestId ||
      typeof claim.claimed_at !== "string"
    ) {
      return respond({
        error: "This payment notification cannot currently be retried. It may already be sent, already processing, or the payment is no longer pending.",
        notificationStatus: "unchanged",
      }, 409);
    }

    const claimedAt = claim.claimed_at;

    const { data: paymentRequest, error: paymentError } =
      await supabaseServer
        .from("manufacturer_onboarding_payment_requests")
        .select(
          "id, contact_enquiry_id, customer_email, agreed_scope, agreed_terms, payment_status, paystack_reference, checkout_url, notification_status, notification_claimed_at",
        )
        .eq("id", paymentRequestId)
        .eq("payment_status", "pending")
        .eq("notification_status", "sending")
        .eq("notification_claimed_at", claimedAt)
        .maybeSingle();

    if (paymentError || !paymentRequest) {
      console.error("Manufacturer payment notification: claimed request lookup failed.");
      return respond({
        error: "The claimed payment request could not be verified. Check its notification status before retrying.",
      }, 409);
    }

    let checkoutUrl: URL | null = null;

    try {
      checkoutUrl = new URL(paymentRequest.checkout_url ?? "");
    } catch {
      checkoutUrl = null;
    }

    if (
      !validEmail(paymentRequest.customer_email) ||
      !paymentRequest.agreed_scope?.trim() ||
      !paymentRequest.agreed_terms?.trim() ||
      !paymentRequest.paystack_reference?.trim() ||
      !checkoutUrl ||
      checkoutUrl.protocol !== "https:" ||
      checkoutUrl.hostname !== "checkout.paystack.com" ||
      checkoutUrl.username ||
      checkoutUrl.password
    ) {
      const { error: releaseError } = await releaseClaim(
        paymentRequestId,
        claimedAt,
        "failed",
      );

      if (releaseError) {
        console.error("Manufacturer payment notification: invalid request claim could not be released.");
      }

      return respond({
        error: "Stored payment request details failed validation. No email was sent.",
        notificationStatus: releaseError ? "sending" : "failed",
      }, 422);
    }

    const { data: enquiry, error: enquiryError } = await supabaseServer
      .from("contact_enquiries")
      .select("full_name, company")
      .eq("id", paymentRequest.contact_enquiry_id)
      .maybeSingle();

    if (enquiryError || !enquiry) {
      const { error: releaseError } = await releaseClaim(
        paymentRequestId,
        claimedAt,
        "failed",
      );

      if (releaseError) {
        console.error("Manufacturer payment notification: missing enquiry claim could not be released.");
      }

      return respond({
        error: "The associated contact enquiry could not be retrieved. No email was sent.",
        notificationStatus: releaseError ? "sending" : "failed",
      }, 422);
    }

    const emailResult = await sendManufacturerOnboardingPaymentRequestEmail({
      recipient: paymentRequest.customer_email,
      customerName: enquiry.full_name,
      companyName: enquiry.company || "Not provided",
      agreedScope: paymentRequest.agreed_scope,
      agreedTerms: paymentRequest.agreed_terms,
      checkoutUrl: checkoutUrl.toString(),
      reference: paymentRequest.paystack_reference,
    });

    const nextStatus = emailResult.success ? "sent" : "failed";
    const { data: updatedRequest, error: updateError } =
      await releaseClaim(paymentRequestId, claimedAt, nextStatus);

    if (updateError || !updatedRequest) {
      console.error("Manufacturer payment notification: email result could not be recorded.");
      return respond({
        error: emailResult.success
          ? "The email provider accepted the notification, but its final database status could not be confirmed. Check the record before retrying."
          : "The email failed and its final database status could not be confirmed. Check the record before retrying.",
        notificationStatus: "unknown",
      }, 500);
    }

    return respond({
      success: emailResult.success,
      paymentRequestId,
      reference: paymentRequest.paystack_reference,
      notificationStatus: nextStatus,
      message: emailResult.success
        ? "Payment instructions have been resubmitted to the stored customer email address."
        : "The payment notification could not be sent. You can retry after checking the email configuration.",
    }, emailResult.success ? 200 : 502);
  } catch {
    console.error("Admin manufacturer payment notification retry failed.");
    return respond({
      error: "Unable to process the payment notification retry.",
    }, 500);
  }
}
