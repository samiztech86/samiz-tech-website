import "server-only";

import { Resend } from "resend";

type HandoverEmailInput = {
  recipient: string;
  recipientName: string;
  projectReference: string;
  projectTitle: string;
  projectLocation: string;
  handoverUrl: string;
  expiresAt: string;
};

type HandoverEmailResult =
  | { success: true; messageId: string }
  | { success: false; error: string };

export async function sendOperationsHandoverInvitation(
  details: HandoverEmailInput,
): Promise<HandoverEmailResult> {
  try {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;

    if (!apiKey || !from) {
      return {
        success: false,
        error: "Email service configuration is incomplete.",
      };
    }

    const resend = new Resend(apiKey);

    const expiry = new Date(details.expiresAt).toLocaleString("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Lagos",
    });

    const { data, error } = await resend.emails.send({
      from,
      to: [details.recipient],
      subject: `Project handover invitation - ${details.projectReference}`,
      text: [
        `Dear ${details.recipientName},`,
        "",
        "Samiz Tech Engineering Ltd invites you to review and acknowledge the handover of your completed project.",
        "",
        `Project reference: ${details.projectReference}`,
        `Project: ${details.projectTitle}`,
        `Location: ${details.projectLocation}`,
        "",
        "Please use the secure link below to review the handover information and complete your acknowledgement:",
        "",
        details.handoverUrl,
        "",
        `This secure link expires: ${expiry} (WAT).`,
        "",
        "If you have questions about the handover, please contact Samiz Tech Engineering Ltd.",
        "",
        "Regards,",
        "Samiz Tech Engineering Ltd",
        "Where Engineering Meets Energy.",
        "https://www.samiztech.com.ng",
      ].join("\n"),
    });

    if (error) {
      return {
        success: false,
        error: error.message || "The email provider rejected the message.",
      };
    }

    if (!data?.id) {
      return {
        success: false,
        error: "The email provider did not return a message ID.",
      };
    }

    return { success: true, messageId: data.id };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected email delivery error occurred.",
    };
  }
}

type OperationsCertificateEmailInput = {
  recipient: string;
  recipientName: string;
  certificateNumber: string;
  projectReference: string;
  projectTitle: string;
  issuedAt: string;
  handoverDate: string;
  pdf: Buffer;
  idempotencyKey: string;
};

type OperationsCertificateEmailResult =
  | { success: true; messageId: string }
  | { success: false; outcome: "failed" | "unknown"; error: string };

export async function sendOperationsCertificateEmail(
  details: OperationsCertificateEmailInput,
): Promise<OperationsCertificateEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    return {
      success: false,
      outcome: "failed",
      error: "Email service configuration is incomplete.",
    };
  }

  if (!Buffer.isBuffer(details.pdf) || details.pdf.length === 0) {
    return {
      success: false,
      outcome: "failed",
      error: "The certificate PDF attachment is missing or invalid.",
    };
  }

  try {
    const resend = new Resend(apiKey);

    const issuedDate = new Date(details.issuedAt).toLocaleDateString("en-NG", {
      dateStyle: "long",
      timeZone: "Africa/Lagos",
    });

    const handoverDate = new Date(details.handoverDate).toLocaleDateString(
      "en-NG",
      {
        dateStyle: "long",
        timeZone: "Africa/Lagos",
      },
    );

    const { data, error } = await resend.emails.send({
      from,
      to: [details.recipient],
      subject: `Installation and Handover Certificate ${details.certificateNumber} - ${details.projectReference}`,
      text: [
        `Dear ${details.recipientName},`,
        "",
        "Congratulations on the successful completion and handover of your project.",
        "",
        "Attached is your official Samiz Tech Engineering Ltd Certificate of Installation and Handover.",
        "",
        `Certificate number: ${details.certificateNumber}`,
        `Project reference: ${details.projectReference}`,
        `Project: ${details.projectTitle}`,
        `Date of handover: ${handoverDate}`,
        `Certificate issue date: ${issuedDate}`,
        "",
        "Please retain the attached PDF for your records. The certificate includes a reference for authenticity verification.",
        "",
        "Thank you for choosing Samiz Tech Engineering Ltd.",
        "",
        "Regards,",
        "Engr. Bode Samuel Ogidiolu",
        "Managing Director",
        "Samiz Tech Engineering Ltd",
        "Where Engineering Meets Energy.",
        "https://www.samiztech.com.ng",
      ].join("\n"),
      attachments: [
        {
          filename: `${details.certificateNumber}.pdf`,
          content: details.pdf,
          contentType: "application/pdf",
        },
      ],
    }, {
      idempotencyKey: details.idempotencyKey,
    });

    if (error) {
      return {
        success: false,
        outcome: "failed",
        error: error.message || "The email provider rejected the message.",
      };
    }

    if (!data?.id) {
      return {
        success: false,
        outcome: "unknown",
        error: "The provider returned no message ID; delivery requires reconciliation.",
      };
    }

    return { success: true, messageId: data.id };
  } catch (error) {
    return {
      success: false,
      outcome: "unknown",
      error:
        error instanceof Error
          ? error.message
          : "The email provider outcome is uncertain.",
    };
  }
}
