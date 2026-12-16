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

const ALLOWED_TRANSITIONS: Record<string, string> = {
  draft: "active",
  active: "installation_completed",
  installation_completed: "commissioning_completed",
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

    if (Number.isFinite(contentLength) && contentLength > 4000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const raw = await request.text();

      if (new TextEncoder().encode(raw).byteLength > 4000) {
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

    const nextStatus = (body as Record<string, unknown>).next_status;

    if (
      typeof nextStatus !== "string" ||
      !Object.values(ALLOWED_TRANSITIONS).includes(nextStatus)
    ) {
      return respond(
        { error: "The requested project status transition is not allowed." },
        400,
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "transition_operations_project_status",
      {
        p_project_id: id,
        p_new_status: nextStatus,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      const message = error.message ?? "";

      if (message.includes("PROJECT_NOT_FOUND")) {
        return respond({ error: "Project not found." }, 404);
      }

      if (message.includes("INVALID_STATUS_TRANSITION")) {
        return respond(
          {
            error:
              "This project cannot move to that status. Refresh the workspace and check its current status.",
          },
          409,
        );
      }

      if (message.includes("CHECKLIST_STAGE_EMPTY")) {
        return respond(
          {
            error:
              "Add the required checklist tasks before completing this project stage.",
          },
          409,
        );
      }

      if (message.includes("CHECKLIST_ITEMS_INCOMPLETE")) {
        return respond(
          {
            error:
              "Every task in the required checklist stage must be passed or marked not applicable before continuing.",
          },
          409,
        );
      }

      console.error("Project status transition failed:", message);
      return respond(
        { error: "Unable to update the project status." },
        500,
      );
    }

    return respond({
      project: data,
      message: "Project status updated successfully.",
    });
  } catch (error) {
    console.error(
      "Project status API failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond(
      { error: "Unable to process the project status transition." },
      500,
    );
  }
}