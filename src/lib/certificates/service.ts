import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { generateOperationsCertificatePdf } from "@/lib/certificates/pdf";
import { sendOperationsCertificateEmail } from "@/lib/email/operations";

const CERTIFICATE_BUCKET = "samiz-operations-certificates";

type ProjectRecord = {
  id: string;
  project_reference: string;
  client_name: string;
  client_email: string | null;
  project_title: string;
  project_location: string;
  project_scope: string;
  status: string;
  handed_over_at: string | null;
};

type CertificateRecord = {
  id: string;
  project_id: string;
  certificate_number: string;
  project_reference: string;
  project_title: string;
  client_name: string;
  client_email: string | null;
  project_location: string;
  project_scope: string;
  handover_date: string;
  issued_at: string;
  issuer_name: string;
  signatory_name: string;
  signatory_title: string;
  storage_bucket: string;
  storage_path: string;
  pdf_sha256: string;
};

export type OperationsCertificateIssueResult =
  | {
      success: true;
      certificate: {
        id: string;
        certificateNumber: string;
        issuedAt: string;
        projectReference: string;
      };
      emailStatus: "sent" | "pending" | "not_configured";
      emailError?: string;
    }
  | {
      success: false;
      error: string;
    };

export type OperationsCertificateEmailRetryResult =
  | {
      success: true;
      emailStatus: "sent";
      certificateNumber: string;
      alreadySent?: boolean;
    }
  | {
      success: false;
      error: string;
    };

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function getVerificationBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const base = configured || "https://www.samiztech.com.ng";

  return base.replace(/\/+$/, "");
}

async function recordCertificateAudit(
  projectId: string,
  eventType: string,
  description: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("operations_audit_events")
    .insert({
      project_id: projectId,
      event_type: eventType,
      actor_type: "system",
      actor_reference: "certificate-service",
      description,
      metadata,
    });

  if (error) {
    console.error("Certificate audit event could not be recorded:", {
      projectId,
      eventType,
      message: error.message,
    });

    throw new Error(
      `Certificate audit event could not be recorded: ${eventType}`,
    );
  }
}

type CertificateEmailClaim = {
  claimToken: string;
  attemptNumber: number;
};

async function claimCertificateEmailAttempt(
  certificateId: string,
): Promise<CertificateEmailClaim | null> {
  const { data: claimToken, error: claimError } = await supabaseAdmin.rpc(
    "claim_operations_certificate_email",
    { p_certificate_id: certificateId },
  );

  if (claimError) {
    throw new Error("Unable to claim the certificate email attempt.");
  }

  if (typeof claimToken !== "string" || !claimToken) {
    return null;
  }

  const { data, error } = await supabaseAdmin
    .from("operations_certificate_email_deliveries")
    .select("attempt_count, claim_token")
    .eq("certificate_id", certificateId)
    .eq("claim_token", claimToken)
    .maybeSingle();

  if (
    error ||
    !data ||
    !Number.isInteger(data.attempt_count) ||
    data.claim_token !== claimToken
  ) {
    throw new Error("Unable to verify the claimed certificate email attempt.");
  }

  return {
    claimToken,
    attemptNumber: data.attempt_count,
  };
}

async function finishCertificateEmailAttempt(
  certificateId: string,
  claimToken: string,
  status: "sent" | "failed" | "unknown",
  providerMessageId?: string,
  errorMessage?: string,
): Promise<void> {
  const { data, error } = await supabaseAdmin.rpc(
    "finish_operations_certificate_email",
    {
      p_certificate_id: certificateId,
      p_claim_token: claimToken,
      p_status: status,
      p_provider_message_id: providerMessageId ?? null,
      p_error: errorMessage?.slice(0, 1000) ?? null,
    },
  );

  if (error || data !== true) {
    console.error("Certificate email state could not be finalized:", {
      certificateId,
      status,
      message: error?.message,
    });

    throw new Error("Certificate email delivery state could not be finalized.");
  }
}

async function getCertificateEmailIdempotencyKey(
  certificateId: string,
  attemptNumber: number,
): Promise<string> {
  return `samiz-cert-${certificateId}-attempt-${attemptNumber}`;
}
async function getExistingCertificate(
  projectId: string,
): Promise<CertificateRecord | null> {
  const { data, error } = await supabaseAdmin
    .from("operations_project_certificates")
    .select(
      "id, project_id, certificate_number, project_reference, project_title, client_name, client_email, project_location, project_scope, handover_date, issued_at, issuer_name, signatory_name, signatory_title, storage_bucket, storage_path, pdf_sha256",
    )
    .eq("project_id", projectId)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to check the existing project certificate.");
  }

  return (data as CertificateRecord | null) ?? null;
}

async function downloadCertificatePdf(
  certificate: CertificateRecord,
): Promise<Buffer> {
  const { data, error } = await supabaseAdmin.storage
    .from(certificate.storage_bucket)
    .download(certificate.storage_path);

  if (error || !data) {
    throw new Error("The archived certificate PDF could not be retrieved.");
  }

  const pdf = Buffer.from(await data.arrayBuffer());

  if (sha256(pdf) !== certificate.pdf_sha256) {
    throw new Error("The archived certificate failed its integrity check.");
  }

  return pdf;
}

async function recordCertificateEmailAuditSafely(
  projectId: string,
  eventType: string,
  description: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    await recordCertificateAudit(projectId, eventType, description, metadata);
  } catch (error) {
    console.error("Certificate email audit recording failed:", {
      projectId,
      eventType,
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

async function getCertificateEmailDeliveryStatus(
  certificateId: string,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("operations_certificate_email_deliveries")
    .select("status")
    .eq("certificate_id", certificateId)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to check certificate email delivery status.");
  }

  return data?.status ?? null;
}

export async function issueOperationsProjectCertificate(
  projectId: string,
): Promise<OperationsCertificateIssueResult> {
  try {
    const { data: projectData, error: projectError } = await supabaseAdmin
      .from("operations_projects")
      .select(
        "id, project_reference, client_name, client_email, project_title, project_location, project_scope, status, handed_over_at",
      )
      .eq("id", projectId)
      .maybeSingle();

    if (projectError || !projectData) {
      return {
        success: false,
        error: "The project record could not be retrieved.",
      };
    }

    const project = projectData as ProjectRecord;

    if (project.status !== "handed_over" || !project.handed_over_at) {
      return {
        success: false,
        error: "A certificate can only be issued after final handover closure.",
      };
    }

    let certificate = await getExistingCertificate(projectId);
    let pdf: Buffer;

    if (!certificate) {
      const { data: certificateNumber, error: numberError } =
        await supabaseAdmin.rpc("next_operations_certificate_number");

      if (numberError || typeof certificateNumber !== "string") {
        return {
          success: false,
          error: "A unique certificate number could not be generated.",
        };
      }

      const verificationToken = randomBytes(32).toString("hex");
      const verificationTokenHash = sha256(verificationToken);
      const issuedAt = new Date().toISOString();
      const issuerName = "Samiz Tech Engineering Ltd";
      const signatoryName = "Engr. Bode Samuel Ogidiolu";
      const signatoryTitle = "Managing Director";

      const verificationUrl =
        `${getVerificationBaseUrl()}/operations/certificates/verify/${verificationToken}`;

      pdf = await generateOperationsCertificatePdf({
        certificateNumber,
        verificationUrl,
        verificationReference: certificateNumber,
        projectReference: project.project_reference,
        projectTitle: project.project_title,
        clientName: project.client_name,
        projectLocation: project.project_location,
        projectScope: project.project_scope,
        handoverDate: project.handed_over_at,
        issuedAt,
        issuerName,
        signatoryName,
        signatoryTitle,
      });

      const pdfHash = sha256(pdf);
      const storagePath = `${project.id}/${certificateNumber}.pdf`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from(CERTIFICATE_BUCKET)
        .upload(storagePath, pdf, {
          contentType: "application/pdf",
          cacheControl: "31536000",
          upsert: false,
        });

      if (uploadError) {
        return {
          success: false,
          error: "The certificate PDF could not be archived.",
        };
      }

      const { data: insertedCertificate, error: insertError } =
        await supabaseAdmin
          .from("operations_project_certificates")
          .insert({
            project_id: project.id,
            certificate_number: certificateNumber,
            project_reference: project.project_reference,
            project_title: project.project_title,
            client_name: project.client_name,
            client_email: project.client_email,
            project_location: project.project_location,
            project_scope: project.project_scope,
            handover_date: project.handed_over_at,
            issued_at: issuedAt,
            issuer_name: issuerName,
            signatory_name: signatoryName,
            signatory_title: signatoryTitle,
            storage_bucket: CERTIFICATE_BUCKET,
            storage_path: storagePath,
            pdf_sha256: pdfHash,
            verification_token_hash: verificationTokenHash,
          })
          .select(
            "id, project_id, certificate_number, project_reference, project_title, client_name, client_email, project_location, project_scope, handover_date, issued_at, issuer_name, signatory_name, signatory_title, storage_bucket, storage_path, pdf_sha256",
          )
          .single();

      if (insertError || !insertedCertificate) {
        certificate = await getExistingCertificate(projectId);

        if (!certificate) {
          return {
            success: false,
            error: "The certificate record could not be created. The archived file has been retained for investigation.",
          };
        }

        pdf = await downloadCertificatePdf(certificate);
      } else {
        certificate = insertedCertificate as CertificateRecord;

        await recordCertificateEmailAuditSafely(
          project.id,
          "certificate_issued",
          `Certificate ${certificate.certificate_number} issued and archived.`,
          {
            certificate_id: certificate.id,
            certificate_number: certificate.certificate_number,
            pdf_sha256: pdfHash,
            storage_bucket: CERTIFICATE_BUCKET,
          },
        );
      }
    } else {
      pdf = await downloadCertificatePdf(certificate);
    }

    if (!certificate) {
      return {
        success: false,
        error: "The certificate record is unavailable.",
      };
    }

    const resultBase = {
      id: certificate.id,
      certificateNumber: certificate.certificate_number,
      issuedAt: certificate.issued_at,
      projectReference: certificate.project_reference,
    };

    if (!certificate.client_email?.trim()) {
      await recordCertificateEmailAuditSafely(
        project.id,
        "certificate_email_skipped",
        `Certificate ${certificate.certificate_number} archived; no client email is registered.`,
        {
          certificate_id: certificate.id,
          certificate_number: certificate.certificate_number,
          reason: "client_email_not_registered",
        },
      );

      return {
        success: true,
        certificate: resultBase,
        emailStatus: "not_configured",
      };
    }

    const claim = await claimCertificateEmailAttempt(certificate.id);

    if (!claim) {
      const deliveryStatus = await getCertificateEmailDeliveryStatus(certificate.id);

      return {
        success: true,
        certificate: resultBase,
        emailStatus: deliveryStatus === "sent" ? "sent" : "pending",
        ...(deliveryStatus !== "sent"
          ? { emailError: "Email delivery is already in progress or requires reconciliation before another attempt." }
          : {}),
      };
    }

    const emailResult = await sendOperationsCertificateEmail({
      recipient: certificate.client_email,
      recipientName: certificate.client_name,
      certificateNumber: certificate.certificate_number,
      projectReference: certificate.project_reference,
      projectTitle: certificate.project_title,
      issuedAt: certificate.issued_at,
      handoverDate: certificate.handover_date,
      pdf,
      idempotencyKey: await getCertificateEmailIdempotencyKey(
        certificate.id,
        claim.attemptNumber,
      ),
    });

    if (!emailResult.success) {
      await finishCertificateEmailAttempt(
        certificate.id,
        claim.claimToken,
        emailResult.outcome,
        undefined,
        emailResult.error,
      );

      await recordCertificateEmailAuditSafely(
        project.id,
        emailResult.outcome === "unknown"
          ? "certificate_email_unknown"
          : "certificate_email_failed",
        `Email delivery ${emailResult.outcome} for certificate ${certificate.certificate_number}.`,
        {
          certificate_id: certificate.id,
          certificate_number: certificate.certificate_number,
          attempt: claim.attemptNumber,
          error: emailResult.error.slice(0, 500),
        },
      );

      return {
        success: true,
        certificate: resultBase,
        emailStatus: "pending",
        emailError: emailResult.error,
      };
    }

    await finishCertificateEmailAttempt(
      certificate.id,
      claim.claimToken,
      "sent",
      emailResult.messageId,
    );

    await recordCertificateEmailAuditSafely(
      project.id,
      "certificate_email_sent",
      `Certificate ${certificate.certificate_number} emailed to the registered client.`,
      {
        certificate_id: certificate.id,
        certificate_number: certificate.certificate_number,
        resend_message_id: emailResult.messageId,
        attempt: claim.attemptNumber,
      },
    );

    return {
      success: true,
      certificate: resultBase,
      emailStatus: "sent",
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected certificate issuance error occurred.",
    };
  }
}

export async function retryOperationsProjectCertificateEmail(
  projectId: string,
): Promise<OperationsCertificateEmailRetryResult> {
  try {
    const { data: projectData, error: projectError } = await supabaseAdmin
      .from("operations_projects")
      .select("id, status, handed_over_at")
      .eq("id", projectId)
      .maybeSingle();

    if (projectError || !projectData) {
      throw new Error("The project could not be verified.");
    }

    if (
      projectData.status !== "handed_over" ||
      !projectData.handed_over_at
    ) {
      throw new Error(
        "Certificate email retry is only available after final handover closure.",
      );
    }

    const certificate = await getExistingCertificate(projectId);

    if (!certificate) {
      throw new Error("No issued certificate exists for this project.");
    }

    const deliveryStatus = await getCertificateEmailDeliveryStatus(certificate.id);

    if (deliveryStatus === "sent") {
      return {
        success: true,
        emailStatus: "sent",
        certificateNumber: certificate.certificate_number,
        alreadySent: true,
      };
    }

    if (deliveryStatus === "unknown" || deliveryStatus === "sending") {
      throw new Error(
        "The previous email outcome requires reconciliation. Automatic retry is blocked to prevent duplicate delivery.",
      );
    }

    if (!certificate.client_email?.trim()) {
      throw new Error(
        "The issued certificate has no registered recipient email address.",
      );
    }

    const pdf = await downloadCertificatePdf(certificate);
    const claim = await claimCertificateEmailAttempt(certificate.id);

    if (!claim) {
      throw new Error(
        "The certificate email could not be claimed. Refresh the project and check its delivery status.",
      );
    }

    const emailResult = await sendOperationsCertificateEmail({
      recipient: certificate.client_email,
      recipientName: certificate.client_name,
      certificateNumber: certificate.certificate_number,
      projectReference: certificate.project_reference,
      projectTitle: certificate.project_title,
      issuedAt: certificate.issued_at,
      handoverDate: certificate.handover_date,
      pdf,
      idempotencyKey: await getCertificateEmailIdempotencyKey(
        certificate.id,
        claim.attemptNumber,
      ),
    });

    if (!emailResult.success) {
      await finishCertificateEmailAttempt(
        certificate.id,
        claim.claimToken,
        emailResult.outcome,
        undefined,
        emailResult.error,
      );

      await recordCertificateEmailAuditSafely(
        projectId,
        emailResult.outcome === "unknown"
          ? "certificate_email_unknown"
          : "certificate_email_failed",
        `Email retry ${emailResult.outcome} for certificate ${certificate.certificate_number}.`,
        {
          certificate_id: certificate.id,
          certificate_number: certificate.certificate_number,
          attempt: claim.attemptNumber,
          error: emailResult.error.slice(0, 500),
          retry: true,
        },
      );

      throw new Error(
        emailResult.outcome === "unknown"
          ? "The provider outcome is uncertain. Automatic retry is blocked pending reconciliation."
          : emailResult.error,
      );
    }

    await finishCertificateEmailAttempt(
      certificate.id,
      claim.claimToken,
      "sent",
      emailResult.messageId,
    );

    await recordCertificateEmailAuditSafely(
      projectId,
      "certificate_email_sent",
      `Certificate ${certificate.certificate_number} emailed to the registered client after retry.`,
      {
        certificate_id: certificate.id,
        certificate_number: certificate.certificate_number,
        resend_message_id: emailResult.messageId,
        attempt: claim.attemptNumber,
        retry: true,
      },
    );

    return {
      success: true,
      emailStatus: "sent",
      certificateNumber: certificate.certificate_number,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected certificate email retry error occurred.",
    };
  }
}
