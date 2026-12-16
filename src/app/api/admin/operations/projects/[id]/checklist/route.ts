import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MAX_BODY_SIZE = 128 * 1024;
const VALID_STAGES = ["installation", "commissioning", "handover"];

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

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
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

    const { id } = await context.params;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return respond({ error: "Invalid project ID." }, 400);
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

    const items = (body as Record<string, unknown>).items;

    if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
      return respond({ error: "Submit between 1 and 100 checklist items." }, 400);
    }

    const validatedItems: Array<{
      checklist_stage: string;
      item_description: string;
      notes: string | null;
      sort_order: number;
    }> = [];

    for (let index = 0; index < items.length; index++) {
      const item = items[index];

      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return respond({ error: `Invalid checklist item at row ${index + 1}.` }, 400);
      }

      const row = item as Record<string, unknown>;
      const stage = typeof row.checklist_stage === "string" ? row.checklist_stage.trim() : "";
      const description = typeof row.item_description === "string" ? row.item_description.trim() : "";
      const notes = row.notes == null ? null : typeof row.notes === "string" ? row.notes.trim() : null;

      if (!VALID_STAGES.includes(stage)) {
        return respond({ error: `Invalid stage at row ${index + 1}.` }, 400);
      }

      if (description.length < 3 || description.length > 1000) {
        return respond({ error: `Task description at row ${index + 1} must contain 3–1000 characters.` }, 400);
      }

      if (row.notes != null && typeof row.notes !== "string") {
        return respond({ error: `Invalid notes at row ${index + 1}.` }, 400);
      }

      if (notes && notes.length > 2000) {
        return respond({ error: `Notes at row ${index + 1} cannot exceed 2000 characters.` }, 400);
      }

      validatedItems.push({
        checklist_stage: stage,
        item_description: description,
        notes,
        sort_order: (index + 1) * 10,
      });
    }

    const { data, error } = await supabaseAdmin.rpc(
      "add_operations_project_checklist_batch",
      {
        p_project_id: id,
        p_checklist_items: validatedItems,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      console.error("Checklist batch creation failed:", error);
      return respond({ error: "Unable to save checklist items." }, 500);
    }

    return respond(
      {
        message: "Checklist items created successfully.",
        count: Array.isArray(data) ? data.length : validatedItems.length,
        items: data,
      },
      201,
    );
  } catch (error) {
    console.error("Checklist batch API error:", error);
    return respond({ error: "An unexpected error occurred." }, 500);
  }
}