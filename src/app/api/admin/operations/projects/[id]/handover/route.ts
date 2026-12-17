import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendOperationsHandoverInvitation } from "@/lib/email/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: HEADERS,
  });
}

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function getApplicationBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL;

  if (!configured) {
    throw new Error("NEXT_PUBLIC_APP_URL is not configured.");
  }

  const parsed = new URL(configured);

  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("NEXT_PUBLIC_APP_URL is invalid.");
  }

  return parsed.origin;
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    const { id } = await context.params;

    if (!UUID_PATTERN.test(id)) {
      return respond({ error: "Invalid project ID." }, 400);
    }

    const contentType = request.headers.get("content-type") ?? "";

    if (!contentType.toLowerCase().startsWith("application/json")) {
      return respond(
        { error: "Content-Type must be application/json." },
        400,
      );
    }

    const contentLength = Number(
      request.headers.get("content-length") ?? "0",
    );

    if (Number.isFinite(contentLength) && contentLength > 16_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const raw = await request.text();

      if (new TextEncoder().encode(raw).byteLength > 16_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(raw);
    } catch {
      return respond(
        { error: "A valid JSON request body is required." },
        400,
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const payload = body as Record<string, unknown>;
    const recipientName = payload.recipient_name;
    const recipientEmail = payload.recipient_email;
    const requestedDays = payload.expires_in_days ?? 7;
    const replacePending = payload.replace_pending === true;
    const reissue = payload.reissue === true;

    if (
      typeof recipientName !== "string" ||
      recipientName.trim().length < 2 ||
      recipientName.trim().length > 160
    ) {
      return respond(
        { error: "Recipient name must contain 2 to 160 characters." },
        400,
      );
    }

    if (
      recipientEmail !== undefined &&
      recipientEmail !== null &&
      typeof recipientEmail !== "string"
    ) {
      return respond({ error: "Invalid recipient email." }, 400);
    }

    const normalizedEmail =
      typeof recipientEmail === "string"
        ? recipientEmail.trim().toLowerCase()
        : null;

    if (
      normalizedEmail !== null &&
      (
        normalizedEmail.length < 5 ||
        normalizedEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      )
    ) {
      return respond({ error: "Enter a valid recipient email." }, 400);
    }

    if (
      typeof requestedDays !== "number" ||
      !Number.isInteger(requestedDays) ||
      requestedDays < 1 ||
      requestedDays > 30
    ) {
      return respond(
        { error: "Expiry must be a whole number of days between 1 and 30." },
        400,
      );
    }

    let applicationBaseUrl: string;

    try {
      applicationBaseUrl = getApplicationBaseUrl();
    } catch (configurationError) {
      console.error(
        "Handover application URL configuration failed:",
        configurationError instanceof Error
          ? configurationError.message
          : "Unknown configuration error",
      );

      return respond(
        { error: "The application URL is not configured correctly." },
        500,
      );
    }

    if (!normalizedEmail) {
      return respond(
        { error: "A registered client email is required before an invitation can be sent." },
        400,
      );
    }

    const { data: projectData, error: projectError } = await supabaseAdmin
      .from("operations_projects")
      .select("*")
      .eq("id", id)
      .single();

    if (projectError || !projectData) {
      return respond({ error: "Unable to load the project details." }, 404);
    }

    const projectDetails = projectData as Record<string, unknown>;
    const registeredName = String(projectDetails.client_name ?? "").trim().toLowerCase();
    const registeredEmail = String(projectDetails.client_email ?? "").trim().toLowerCase();

    if (!registeredEmail || registeredEmail !== normalizedEmail) {
      return respond(
        { error: "The invitation email must match the email registered on this project." },
        400,
      );
    }

    if (registeredName !== recipientName.trim().toLowerCase()) {
      return respond(
        { error: "The recipient name must match the client registered on this project." },
        400,
      );
    }
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256")
      .update(rawToken, "utf8")
      .digest("hex");

    const expiresAt = new Date(
      Date.now() + requestedDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    const rpcName = reissue
      ? "reissue_operations_handover_request"
      : replacePending
        ? "replace_operations_handover_request"
        : "create_operations_handover_request";

    const { data, error } = await supabaseAdmin.rpc(
      rpcName,      {
        p_project_id: id,
        p_token_hash: tokenHash,
        p_recipient_name: recipientName.trim(),
        p_recipient_email: normalizedEmail,
        p_expires_at: expiresAt,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      const message = error.message ?? "";

      if (message.includes("PROJECT_NOT_FOUND")) {
        return respond({ error: "Project not found." }, 404);
      }

      if (
        message.includes("PROJECT_NOT_READY_FOR_HANDOVER") ||
        message.includes("REQUIRED_CHECKLIST_STAGE_EMPTY") ||
        message.includes("CHECKLIST_ITEMS_INCOMPLETE")
      ) {
        return respond(
          {
            error:
              "The project is not ready for handover. Complete commissioning and all required checklist stages first.",
          },
          409,
        );
      }

      if (
        message.includes("RECIPIENT_NAME_MISMATCH") ||
        message.includes("RECIPIENT_EMAIL_MISMATCH")
      ) {
        return respond(
          {
            error:
              "The recipient details must match the client's registered project details.",
          },
          400,
        );
      }

      if (message.includes("PENDING_HANDOVER_REQUEST_EXISTS")) {
        return respond(
          {
            error:
              "An active handover request already exists for this project.",
          },
          409,
        );
      }

      if (
        message.includes("PROJECT_NOT_AWAITING_HANDOVER") ||
        message.includes("NO_PREVIOUS_INVITATION_TO_REISSUE")
      ) {
        return respond(
          {
            error:
              "This project has no eligible previous invitation to reissue, or it is not awaiting handover.",
          },
          409,
        );
      }

      if (
        message.includes("CLIENT_ACKNOWLEDGEMENT_MUST_REMAIN_PENDING") ||
        message.includes("CLIENT_ACKNOWLEDGEMENT_ITEM_MISSING_OR_DUPLICATED")
      ) {
        return respond(
          {
            error:
              "The mandatory client acknowledgement must exist exactly once and remain pending before a new invitation can be issued.",
          },
          409,
        );
      }

      if (
        message.includes("INVALID_REISSUE_PARAMETERS") ||
        message.includes("INVALID_HANDOVER_EXPIRY")
      ) {
        return respond(
          { error: "The invitation details or expiry period are invalid." },
          400,
        );
      }
      console.error("Handover request creation failed:", message);
      return respond(
        { error: "Unable to create the handover request." },
        500,
      );
    }

    let handoverUrl: string;

    try {
      handoverUrl =
        `${applicationBaseUrl}/operations/handover/` +
        encodeURIComponent(rawToken);
    } catch (configurationError) {
      console.error(
        "Handover application URL configuration failed:",
        configurationError instanceof Error
          ? configurationError.message
          : "Unknown configuration error",
      );

      return respond(
        {
          error:
            "The request was created, but the application URL is not configured. Contact the system administrator.",
          request_created: true,
          request: data,
        },
        500,
      );
    }

    const emailResult = await sendOperationsHandoverInvitation({
      recipient: normalizedEmail,
      recipientName: recipientName.trim(),
      projectReference: String(projectDetails.project_reference ?? "Samiz project"),
      projectTitle: String(projectDetails.project_title ?? projectDetails.title ?? projectDetails.project_reference ?? "Project handover"),
      projectLocation: String(projectDetails.project_location ?? projectDetails.location ?? ""),
      handoverUrl,
      expiresAt,
    });

    return respond(
      {
        request: data,
        handover_url: handoverUrl,
        expires_at: expiresAt,
        email_sent: emailResult.success,
        email_message_id: emailResult.success ? emailResult.messageId : null,
        email_error: emailResult.success ? null : emailResult.error,
        message: emailResult.success
          ? `The handover invitation email was sent to ${normalizedEmail}.`
          : `The invitation was created, but email delivery to ${normalizedEmail} failed. The secure link is available below.`,
      },
      replacePending || reissue ? 200 : 201,
    );
  } catch (error) {
    console.error(
      "Handover request API failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond(
      { error: "Unable to process the handover request." },
      500,
    );
  }
}
