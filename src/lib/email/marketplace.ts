import "server-only";

import { Resend } from "resend";

type MarketplaceEmailResult =
  | { success: true }
  | { success: false; error: string };

type QuoteRequestNotification = {
  requestId: string;
  productName: string;
  supplierEmail: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  organizationName?: string | null;
  quantity?: number | null;
  quantityUnit?: string | null;
  deliveryLocation?: string | null;
  customerMessage?: string | null;
};

type SupplierQuoteNotification = {
  requestId: string;
  quoteId: string;
  productName: string;
  customerName: string;
  customerEmail: string;
  quoteAmount: number;
  currency: string;
  estimatedLeadTime?: string | null;
  quoteValidUntil?: string | null;
  supplierMessage: string;
};

function getMarketplaceEmailConfiguration() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    throw new Error("Marketplace email configuration is incomplete.");
  }

  return { resend: new Resend(apiKey), from };
}

async function sendMarketplaceEmail(
  recipient: string,
  subject: string,
  lines: string[],
): Promise<MarketplaceEmailResult> {
  try {
    const { resend, from } = getMarketplaceEmailConfiguration();

    const { data, error } = await resend.emails.send({
      from,
      to: [recipient],
      subject,
      text: [
        ...lines,
        "",
        "Samiz Tech Engineering Ltd",
        "Where Engineering Meets Energy",
      ].join("\n"),
    });

    if (error) {
      return {
        success: false,
        error: error.message || "Resend rejected the email.",
      };
    }

    if (!data?.id) {
      return {
        success: false,
        error: "Resend did not return an email ID.",
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown marketplace email error.",
    };
  }
}

export async function sendMarketplaceQuoteRequestNotification(
  details: QuoteRequestNotification,
): Promise<MarketplaceEmailResult> {
  const lines = [
    "A customer has submitted a new marketplace quote request.",
    "",
    `Request reference: ${details.requestId}`,
    `Product: ${details.productName}`,
    `Customer: ${details.customerName}`,
    `Customer email: ${details.customerEmail}`,
    `Customer phone: ${details.customerPhone}`,
    `Organisation: ${details.organizationName || "Not provided"}`,
    `Quantity: ${
      details.quantity == null
        ? "Not specified"
        : `${details.quantity} ${details.quantityUnit || ""}`.trim()
    }`,
    `Delivery location: ${details.deliveryLocation || "Not provided"}`,
    "",
    "Customer specifications or message:",
    details.customerMessage || "No additional details provided.",
    "",
    "Please sign in to your Samiz Tech Marketplace supplier dashboard to review the request and submit your quotation.",
  ];

  return sendMarketplaceEmail(
    details.supplierEmail,
    `New quote request: ${details.productName}`,
    lines,
  );
}

export async function sendMarketplaceSupplierQuoteNotification(
  details: SupplierQuoteNotification,
): Promise<MarketplaceEmailResult> {
  const lines = [
    `Hello ${details.customerName},`,
    "",
    "The supplier has submitted a quotation for your marketplace request.",
    "",
    `Request reference: ${details.requestId}`,
    `Quotation reference: ${details.quoteId}`,
    `Product: ${details.productName}`,
    `Quoted total: ${details.currency} ${details.quoteAmount.toLocaleString("en-NG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    `Estimated lead time: ${details.estimatedLeadTime || "Not specified"}`,
    `Quotation valid until: ${details.quoteValidUntil || "Not specified"}`,
    "",
    "Supplier terms and message:",
    details.supplierMessage,
    "",
    "You can review this quotation and accept it through the Samiz Tech marketplace. If you accept, complete payment through the marketplace checkout. This email does not confirm that the quotation has been accepted or paid.",
  ];

  return sendMarketplaceEmail(
    details.customerEmail,
    `Supplier quotation received: ${details.productName}`,
    lines,
  );
}

// Reusable notification helper for persisted marketplace events.
// Email delivery failures must not undo the associated database operation.
export async function sendMarketplaceEventNotifications(details: {
  recipientEmails: Array<string | null | undefined>;
  subject: string;
  adminSubject?: string;
  lines: string[];
}): Promise<MarketplaceEmailResult> {
  const recipients = new Map<string, string>();

  for (const email of details.recipientEmails) {
    const normalized = email?.trim().toLowerCase();

    if (normalized && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      recipients.set(normalized, details.subject);
    }
  }

  const adminEmail = process.env.MARKETPLACE_ADMIN_EMAIL?.trim().toLowerCase();

  if (adminEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    recipients.set(adminEmail, details.adminSubject || details.subject);
  } else {
    console.error(
      "Marketplace admin notification skipped: MARKETPLACE_ADMIN_EMAIL is not configured with a valid email address.",
    );
  }

  if (recipients.size === 0) {
    return {
      success: false,
      error: "No valid recipients are configured for this marketplace notification.",
    };
  }

  const results = await Promise.all(
    Array.from(recipients.entries()).map(([email, subject]) =>
      sendMarketplaceEmail(email, subject, details.lines),
    ),
  );

  const failures = results.filter(
    (result): result is { success: false; error: string } => !result.success,
  );

  if (failures.length > 0) {
    return {
      success: false,
      error: `${failures.length} marketplace notification email(s) failed.`,
    };
  }

  return { success: true };
}

/**
 * Sends a direct operational message to exactly one supplier.
 * Unlike marketplace event notifications, this does not copy the admin
 * or any other recipient on the email.
 */
export async function sendMarketplaceSupplierCampaignEmail(
  recipient: string,
  subject: string,
  message: string,
) {
  return sendMarketplaceEmail(recipient, subject, message.split(/\r?\n/));
}

// Sends a manufacturer onboarding payment request to the enquiry's
// customer email only. It does not approve or activate the manufacturer.
export async function sendManufacturerOnboardingPaymentRequestEmail(details: {
  recipient: string;
  customerName: string;
  companyName: string;
  agreedScope: string;
  agreedTerms: string;
  checkoutUrl: string;
  reference: string;
}): Promise<MarketplaceEmailResult> {
  const lines = [
    `Hello ${details.customerName},`,
    "",
    "Samiz Tech Engineering Ltd is pleased to share the payment request for your manufacturer onboarding with the Samiz Tech marketplace.",
    "",
    `Company: ${details.companyName}`,
    "One-time manufacturer onboarding fee: NGN 250,000",
    "Payment currency: NGN",
    "",
    "Agreed onboarding scope:",
    details.agreedScope,
    "",
    "Agreed commercial terms:",
    details.agreedTerms,
    "",
    `Payment reference: ${details.reference}`,
    `Secure Paystack checkout: ${details.checkoutUrl}`,
    "",
    "Please use the secure checkout link above to complete payment. This payment covers the agreed onboarding fee only; the marketplace sales commission remains a separate 5% charge on successfully completed marketplace sales.",
    "",
    "Payment does not automatically approve your company, verify your business credentials, or publish your company profile or products. Those steps remain subject to Samiz Tech's onboarding review.",
    "",
    "If you have questions about this payment request, please contact Samiz Tech Engineering Ltd before making payment.",
  ];

  return sendMarketplaceEmail(
    details.recipient,
    "Samiz Tech: Manufacturer onboarding payment request",
    lines,
  );
}

// Sends the official payment receipt PDF to the customer email stored
// against the verified manufacturer onboarding receipt.
export async function sendManufacturerOnboardingReceiptEmail(details: {
  recipient: string;
  customerName: string;
  companyName: string;
  receiptNumber: string;
  amount: string;
  paymentReference: string;
  paidAt: string;
  pdf: Buffer;
}): Promise<MarketplaceEmailResult> {
  try {
    if (
      !details.recipient.trim() ||
      !details.receiptNumber.trim() ||
      !details.paymentReference.trim() ||
      details.pdf.length === 0
    ) {
      return {
        success: false,
        error: "Receipt email is missing required details or PDF attachment.",
      };
    }

    const { resend, from } = getMarketplaceEmailConfiguration();

    const { data, error } = await resend.emails.send({
      from,
      to: [details.recipient],
      subject: `Samiz Tech payment receipt: ${details.receiptNumber}`,
      text: [
        `Hello ${details.customerName},`,
        "",
        "We have successfully verified your manufacturer onboarding payment through Paystack.",
        "",
        `Company: ${details.companyName}`,
        `Receipt number: ${details.receiptNumber}`,
        `Amount received: ${details.amount}`,
        `Payment reference: ${details.paymentReference}`,
        `Payment date: ${details.paidAt}`,
        "",
        "Your official payment receipt is attached as a PDF.",
        "",
        "This receipt confirms payment only. It does not confirm completion of manufacturer onboarding, business verification, product certification, or approval/publication of products on the Samiz marketplace. Those steps remain subject to separate Samiz Tech review and approval.",
        "",
        "Please retain the attached receipt for your records.",
        "",
        "Samiz Tech Engineering Ltd",
        "Where Engineering Meets Energy",
      ].join("\n"),
      attachments: [
        {
          filename: `${details.receiptNumber}.pdf`,
          content: details.pdf,
        },
      ],
    });

    if (error) {
      return {
        success: false,
        error: error.message || "Resend rejected the receipt email.",
      };
    }

    if (!data?.id) {
      return {
        success: false,
        error: "Resend did not return an email ID for the receipt.",
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown manufacturer receipt email error.",
    };
  }
}
