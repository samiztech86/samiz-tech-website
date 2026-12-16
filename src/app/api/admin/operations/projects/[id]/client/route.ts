import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function requiredString(
  body: Record<string, unknown>,
  key: string,
  minLength: number,
  maxLength: number,
): string | null {
  const value = body[key];

  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  if (
    trimmed.length < minLength ||
    trimmed.length > maxLength
  ) {
    return null;
  }

  return trimmed;
}

function optionalString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null | undefined {
  const value = body[key];

  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value !== "string") return undefined;

  const trimmed = value.trim();

  if (!trimmed) return null;
  if (trimmed.length > maxLength) return undefined;

  return trimmed;
}

export async function PATCH(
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
        415,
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

    if (!isRecord(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const expectedUpdatedAt = body.expected_updated_at;

    if (
      typeof expectedUpdatedAt !== "string" ||
      !Number.isFinite(Date.parse(expectedUpdatedAt))
    ) {
      return respond(
        { error: "A valid expected_updated_at timestamp is required." },
        400,
      );
    }

    const clientName = requiredString(body, "client_name", 2, 160);
    const clientPhone = requiredString(body, "client_phone", 7, 40);
    const projectLocation = requiredString(
      body,
      "project_location",
      3,
      300,
    );

    if (!clientName) {
      return respond({ error: "Enter a valid client name." }, 400);
    }

    if (!clientPhone) {
      return respond({ error: "Enter a valid client phone number." }, 400);
    }

    if (!projectLocation) {
      return respond({ error: "Enter a valid project location." }, 400);
    }

    const clientCompany = optionalString(body, "client_company", 160);
    const clientEmail = optionalString(body, "client_email", 254);

    if (
      clientCompany === undefined ||
      clientEmail === undefined
    ) {
      return respond(
        { error: "Company or email field has an invalid value or exceeds its allowed length." },
        400,
      );
    }

    if (
      clientEmail !== null &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)
    ) {
      return respond(
        { error: "Enter a valid client email address." },
        400,
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "update_operations_project_client",
      {
        p_project_id: id,
        p_expected_updated_at: expectedUpdatedAt,
        p_client_name: clientName,
        p_client_company: clientCompany,
        p_client_email: clientEmail,
        p_client_phone: clientPhone,
        p_project_location: projectLocation,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      const message = error.message ?? "";

      if (message.includes("PROJECT_NOT_FOUND")) {
        return respond({ error: "Project not found." }, 404);
      }

      if (message.includes("CLIENT_DETAILS_CONFLICT")) {
        return respond(
          {
            error: "Client details changed since you opened the editor. Reload the Project Register and review the latest information.",
          },
          409,
        );
      }

      if (message.includes("CLIENT_DETAILS_UNCHANGED")) {
        return respond(
          { error: "No changes were made to the client details." },
          400,
        );
      }

      if (message.includes("CLIENT_DETAILS_INVALID")) {
        return respond(
          { error: "One or more client details are invalid." },
          400,
        );
      }

      console.error("Project client details update failed:", message);

      return respond(
        { error: "Unable to update client details." },
        500,
      );
    }

    return respond({ project: data });
  } catch (error) {
    console.error(
      "Project client details PATCH failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond(
      { error: "Unable to update client details." },
      500,
    );
  }
}