import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { generateManufacturerOnboardingReceiptPdf } from "@/lib/receipts/manufacturer-onboarding-pdf";
import { sendManufacturerOnboardingReceiptEmail } from "@/lib/email/marketplace";

export type ManufacturerReceiptDeliveryStatus =
  | "sent"
  | "sending"
  | "pending"
  | "failed"
  | "unknown";

type ReceiptEmailStatus = "sent" | "sending" | "pending" | "failed";

type ReceiptRow = {
  id: string;
  receipt_number: string;
  company_name: string;
  customer_name: string;
  customer_email: string;
  amount_kobo: number;
  currency: string;
  payment_method: string;
  paystack_reference: string;
  paystack_transaction_id: number;
  paid_at: string;
  description: string;
  email_status: ReceiptEmailStatus;
  email_sent_at: string | null;
};

function formatPaidAt(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid receipt payment date.");
  }

  return date.toLocaleString("en-NG", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }) + " WAT";
}

function asReceiptRow(value: unknown): ReceiptRow | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const row = value as Partial<ReceiptRow>;

  if (
    typeof row.id !== "string" ||
    typeof row.receipt_number !== "string" ||
    typeof row.company_name !== "string" ||
    typeof row.customer_name !== "string" ||
    typeof row.customer_email !== "string" ||
    typeof row.amount_kobo !== "number" ||
    typeof row.currency !== "string" ||
    typeof row.payment_method !== "string" ||
    typeof row.paystack_reference !== "string" ||
    typeof row.paystack_transaction_id !== "number" ||
    !Number.isSafeInteger(row.paystack_transaction_id) ||
    row.paystack_transaction_id <= 0 ||
    typeof row.paid_at !== "string" ||
    typeof row.description !== "string" ||
    !["sent", "sending", "pending", "failed"].includes(row.email_status ?? "") ||
    !(row.email_sent_at === null || typeof row.email_sent_at === "string")
  ) {
    return null;
  }

  return row as ReceiptRow;
}

async function getReceipt(
  paymentRequestId: string,
): Promise<ReceiptRow | null> {
  const { data, error } = await supabaseAdmin
    .from("manufacturer_onboarding_receipts")
    .select(
      "id, receipt_number, company_name, customer_name, customer_email, amount_kobo, currency, payment_method, paystack_reference, paystack_transaction_id, paid_at, description, email_status, email_sent_at",
    )
    .eq("payment_request_id", paymentRequestId)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to retrieve manufacturer payment receipt.");
  }

  return asReceiptRow(data);
}

export async function processManufacturerOnboardingReceipt(
  paymentRequestId: string,
  options?: { resendSentReceipt?: boolean },
): Promise<{
  receiptNumber: string | null;
  emailStatus: ManufacturerReceiptDeliveryStatus;
}> {
  try {
    if (!paymentRequestId) {
      throw new Error("Payment request ID is required.");
    }

    const { data: createdData, error: createError } =
      await supabaseAdmin.rpc(
        "create_manufacturer_onboarding_receipt",
        { p_payment_request_id: paymentRequestId },
      );

    if (createError) {
      throw new Error("Receipt creation failed.");
    }

    const createdRows = Array.isArray(createdData)
      ? createdData
      : createdData
        ? [createdData]
        : [];

    let receipt = asReceiptRow(createdRows[0]);

    if (!receipt) {
      receipt = await getReceipt(paymentRequestId);
    }

    if (!receipt) {
      throw new Error("No receipt was returned for the verified payment.");
    }

    const resendSentReceipt = options?.resendSentReceipt === true;

    if (resendSentReceipt) {
      if (receipt.email_status !== "sent" || !receipt.email_sent_at) {
        return {
          receiptNumber: receipt.receipt_number,
          emailStatus: receipt.email_status,
        };
      }
    } else if (receipt.email_status === "sent" && receipt.email_sent_at) {
      return {
        receiptNumber: receipt.receipt_number,
        emailStatus: "sent",
      };
    }

    const claimFunction = resendSentReceipt
      ? "claim_manufacturer_onboarding_receipt_resend"
      : "claim_manufacturer_onboarding_receipt_email";

    const { data: claimData, error: claimError } =
      await supabaseAdmin.rpc(
        claimFunction,
        { p_receipt_id: receipt.id },
      );

    if (claimError) {
      throw new Error("Receipt email delivery could not be claimed.");
    }

    const claimRows = Array.isArray(claimData)
      ? claimData
      : claimData
        ? [claimData]
        : [];

    const claimedReceipt = asReceiptRow(claimRows[0]);

    if (!claimedReceipt) {
      const latestReceipt = await getReceipt(paymentRequestId);

      return {
        receiptNumber: latestReceipt?.receipt_number ?? receipt.receipt_number,
        emailStatus: latestReceipt?.email_status ?? "pending",
      };
    }

    receipt = claimedReceipt;

    try {
      const pdf = await generateManufacturerOnboardingReceiptPdf({
        receiptNumber: receipt.receipt_number,
        companyName: receipt.company_name,
        customerName: receipt.customer_name,
        customerEmail: receipt.customer_email,
        amountKobo: receipt.amount_kobo,
        currency: receipt.currency,
        paymentMethod: receipt.payment_method,
        paystackReference: receipt.paystack_reference,
        paidAt: receipt.paid_at,
        description: receipt.description,
      });

      const emailResult = await sendManufacturerOnboardingReceiptEmail({
        recipient: receipt.customer_email,
        customerName: receipt.customer_name,
        companyName: receipt.company_name,
        receiptNumber: receipt.receipt_number,
        amount: "NGN 250,000.00",
        paymentReference: receipt.paystack_reference,
        paidAt: formatPaidAt(receipt.paid_at),
        pdf,
      });

      if (!emailResult.success) {
        const safeError = emailResult.error
          .replace(/[\r\n]+/g, " ")
          .slice(0, 500);

        const { error: updateError } = await supabaseAdmin
          .from("manufacturer_onboarding_receipts")
          .update({
            email_status: "failed",
            email_error: safeError,
            updated_at: new Date().toISOString(),
          })
          .eq("id", receipt.id)
          .eq("email_status", "sending");

        if (updateError) {
          console.error("Manufacturer receipt: failed delivery status could not be saved.");
        }

        console.error("Manufacturer receipt email delivery failed.");

        return {
          receiptNumber: receipt.receipt_number,
          emailStatus: "failed",
        };
      }

      const { error: sentUpdateError } = await supabaseAdmin
        .from("manufacturer_onboarding_receipts")
        .update({
          email_status: "sent",
          email_sent_at: new Date().toISOString(),
          email_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", receipt.id)
        .eq("email_status", "sending");

      if (sentUpdateError) {
        console.error(
          "Manufacturer receipt: email was accepted but delivery status could not be saved.",
        );

        return {
          receiptNumber: receipt.receipt_number,
          emailStatus: "sending",
        };
      }

      return {
        receiptNumber: receipt.receipt_number,
        emailStatus: "sent",
      };
    } catch {
      const { error: updateError } = await supabaseAdmin
        .from("manufacturer_onboarding_receipts")
        .update({
          email_status: "failed",
          email_error: "Receipt PDF generation or email delivery failed.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", receipt.id)
        .eq("email_status", "sending");

      if (updateError) {
        console.error("Manufacturer receipt: failure status could not be saved.");
      }

      console.error("Manufacturer receipt PDF or email processing failed.");

      return {
        receiptNumber: receipt.receipt_number,
        emailStatus: "failed",
      };
    }
  } catch {
    console.error("Manufacturer receipt processing failed.");

    return {
      receiptNumber: null,
      emailStatus: "unknown",
    };
  }
}
