import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { processManufacturerOnboardingReceipt } from "@/lib/receipts/manufacturer-onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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
      !request.headers.get("content-type")?.toLowerCase().includes("application/json")
    ) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");

    if (contentLength > 2048) {
      return respond({ error: "Request body is too large." }, 413);
    }

    let parsed: unknown;

    try {
      parsed = await request.json();
    } catch {
      return respond({ error: "A valid JSON body is required." }, 400);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return respond({ error: "Invalid receipt retry request." }, 400);
    }

    const body = parsed as Record<string, unknown>;
    const paymentRequestId =
      typeof body.paymentRequestId === "string"
        ? body.paymentRequestId.trim()
        : "";

    if (!isUuid(paymentRequestId)) {
      return respond({ error: "A valid payment request ID is required." }, 400);
    }

    if (
      body.resendSentReceipt !== undefined &&
      typeof body.resendSentReceipt !== "boolean"
    ) {
      return respond({ error: "Invalid receipt resend option." }, 400);
    }

    const resendSentReceipt = body.resendSentReceipt === true;

    const result = await processManufacturerOnboardingReceipt(
      paymentRequestId,
      { resendSentReceipt },
    );

    if (resendSentReceipt && result.emailStatus !== "sent") {
      return respond({
        success: false,
        receiptNumber: result.receiptNumber,
        emailStatus: result.emailStatus,
        message:
          "Only an already-sent receipt can be regenerated and resent. Current receipt status: " +
          result.emailStatus,
      }, 409);
    }

    return respond({
      success: result.emailStatus === "sent",
      receiptNumber: result.receiptNumber,
      emailStatus: result.emailStatus,
      message:
        result.emailStatus === "sent"
          ? resendSentReceipt
            ? "Receipt regenerated and resent successfully."
            : "Receipt email sent successfully."
          : result.emailStatus === "sending"
            ? "Receipt email is already being processed."
            : "Receipt processing could not be confirmed. Check the payment and receipt records before retrying.",
    });
  } catch {
    console.error("Admin manufacturer receipt retry failed.");
    return respond({ error: "Unable to process the receipt email retry." }, 500);
  }
}
