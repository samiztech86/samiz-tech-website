import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { issueOperationsProjectCertificate } from "@/lib/certificates/service";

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
  return NextResponse.json(body, { status, headers: HEADERS });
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

type RouteContext = {
  params: Promise<{ id: string }>;
};

function mapClosureError(message: string) {
  if (message.includes("PROJECT_NOT_FOUND")) {
    return respond({ error: "Project not found." }, 404);
  }

  if (message.includes("PROJECT_NOT_READY_FOR_FINAL_CLOSURE")) {
    return respond({
      error: "Final closure is only available after genuine client acceptance.",
    }, 409);
  }

  if (message.includes("VALID_CLIENT_SIGNOFF_NOT_FOUND_OR_AMBIGUOUS")) {
    return respond({
      error: "A single valid client sign-off matching the accepted invitation could not be verified.",
    }, 409);
  }

  if (
    message.includes("MANDATORY_CLIENT_ACKNOWLEDGEMENT_MISSING_OR_AMBIGUOUS") ||
    message.includes("CLIENT_ACKNOWLEDGEMENT_DOES_NOT_MATCH_SIGNOFF")
  ) {
    return respond({
      error: "The mandatory client handover acknowledgement is missing or does not match the recorded sign-off.",
    }, 409);
  }

  if (message.includes("REQUIRED_CHECKLIST_STAGE_MISSING")) {
    return respond({
      error: "One or more required checklist stages are missing.",
    }, 409);
  }

  if (message.includes("CHECKLIST_ITEMS_INCOMPLETE")) {
    return respond({
      error: "Every installation, commissioning and handover checklist item must be passed or marked not applicable.",
    }, 409);
  }

  if (message.includes("PROJECT_CLOSURE_UPDATE_FAILED")) {
    return respond({
      error: "The project could not be closed. Refresh and verify its status.",
    }, 409);
  }

  return null;
}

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
      return respond({ error: "Content-Type must be application/json." }, 400);
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > 2000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const raw = await request.text();

      if (new TextEncoder().encode(raw).byteLength > 2000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }

    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const { data, error } = await supabaseAdmin.rpc(
      "close_operations_project_handover",
      {
        p_project_id: id,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      const mapped = mapClosureError(error.message ?? "");
      if (mapped) return mapped;

      console.error("Final project closure failed:", error.message);
      return respond({ error: "Unable to complete final project closure." }, 500);
    }

    let certificateResult: Awaited<
      ReturnType<typeof issueOperationsProjectCertificate>
    >;

    try {
      certificateResult = await issueOperationsProjectCertificate(id);
    } catch (certificateError) {
      console.error(
        "Project closed; certificate issuance threw an unexpected error:",
        certificateError instanceof Error
          ? certificateError.message
          : "Unknown certificate error",
      );

      return respond({
        project: data,
        message: "Final project handover closure completed successfully.",
        certificatePending: true,
        certificateError: "Certificate issuance is pending. Refresh the project workspace to check its status.",
      });
    }

    if (!certificateResult.success) {
      console.error(
        "Project closed; certificate issuance pending:",
        certificateResult.error,
      );

      return respond({
        project: data,
        message: "Final project handover closure completed successfully.",
        certificatePending: true,
        certificateError: certificateResult.error,
      });
    }

    return respond({
      project: data,
      message: "Final project handover closure completed successfully.",
      certificate: certificateResult.certificate,
      certificatePending: false,
      certificateEmailStatus: certificateResult.emailStatus,
      ...(certificateResult.emailError
        ? { certificateEmailError: certificateResult.emailError }
        : {}),
    });
  } catch (error) {
    console.error(
      "Final project closure API failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to process final project closure." }, 500);
  }
}
