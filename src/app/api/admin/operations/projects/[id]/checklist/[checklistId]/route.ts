import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MAX_BODY_SIZE = 16 * 1024;
const VALID_STATUSES = ["pending", "passed", "failed", "not_applicable"];

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; checklistId: string }> },
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const origin = request.headers.get("origin");

    if (!origin || origin !== request.nextUrl.origin) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > MAX_BODY_SIZE) {
      return respond({ error: "Request body is too large." }, 413);
    }

    const { id, checklistId } = await context.params;
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(id) || !uuidPattern.test(checklistId)) {
      return respond({ error: "Invalid project or checklist item ID." }, 400);
    }

    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > MAX_BODY_SIZE) {
      return respond({ error: "Request body is too large." }, 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return respond({ error: "Invalid JSON body." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const record = body as Record<string, unknown>;
    const status = typeof record.status === "string" ? record.status.trim() : "";
    const completedBy = typeof record.completed_by === "string"
      ? record.completed_by.trim()
      : "";
    const notes = record.notes == null
      ? null
      : typeof record.notes === "string"
        ? record.notes.trim()
        : null;

    if (!VALID_STATUSES.includes(status)) {
      return respond({ error: "Invalid checklist status." }, 400);
    }

    if (record.completed_by != null && typeof record.completed_by !== "string") {
      return respond({ error: "Invalid technician name." }, 400);
    }

    if (record.notes != null && typeof record.notes !== "string") {
      return respond({ error: "Invalid checklist notes." }, 400);
    }

    if (status !== "pending" && (completedBy.length < 2 || completedBy.length > 180)) {
      return respond({ error: "Enter the name of the person who checked this item." }, 400);
    }

    if (completedBy.length > 180) {
      return respond({ error: "Technician name cannot exceed 180 characters." }, 400);
    }

    if (notes && notes.length > 2000) {
      return respond({ error: "Notes cannot exceed 2000 characters." }, 400);
    }

    const { data, error } = await supabaseAdmin.rpc(
      "update_operations_project_checklist_item",
      {
        p_project_id: id,
        p_checklist_item_id: checklistId,
        p_status: status,
        p_completed_by: status === "pending" ? null : completedBy,
        p_notes: notes,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      console.error("Checklist item update failed:", error);
      return respond({ error: "Unable to update checklist item." }, 500);
    }

    return respond({
      message: "Checklist item updated successfully.",
      item: data,
    });
  } catch (error) {
    console.error("Checklist update API error:", error);
    return respond({ error: "An unexpected error occurred." }, 500);
  }
}