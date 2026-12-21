import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function validOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return respond({ error: "Invalid candidate ID." }, 400);
    }

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }

    if (!isRecord(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const reviewStatus = body.review_status;
    if (reviewStatus !== "approved" && reviewStatus !== "rejected") {
      return respond({ error: "Review status must be approved or rejected." }, 400);
    }

    let reviewNote: string | null = null;
    if (body.review_note !== undefined && body.review_note !== null) {
      if (typeof body.review_note !== "string" || body.review_note.trim().length > 1_000) {
        return respond({ error: "Review note must be text of at most 1,000 characters." }, 400);
      }
      reviewNote = body.review_note.trim() || null;
    }

    const { data, error } = await supabaseAdmin
      .from("growth_discovery_candidates")
      .update({
        review_status: reviewStatus,
        review_note: reviewNote,
        reviewed_by: "admin",
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .neq("review_status", "converted")
      .select("id, title, review_status, review_note, reviewed_by, reviewed_at")
      .maybeSingle();

    if (error) {
      console.error("Growth discovery candidate review failed:", error.message);
      return respond({ error: "Unable to update candidate review." }, 500);
    }

    if (!data) {
      return respond(
        { error: "Candidate not found or already converted. Converted candidates cannot be changed." },
        409
      );
    }

    return respond({
      candidate: data,
      assessment_queued: false,
    });
  } catch (error) {
    console.error(
      "Growth discovery candidate PATCH failed:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return respond({ error: "Unable to update candidate review." }, 500);
  }
}