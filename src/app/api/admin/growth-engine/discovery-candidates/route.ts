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

const reviewStatuses = ["pending", "approved", "rejected", "converted"];

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export async function GET(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const requestedStatus = request.nextUrl.searchParams.get("status");
    if (requestedStatus && !reviewStatuses.includes(requestedStatus)) {
      return respond({ error: "Invalid review status." }, 400);
    }

    let query = supabaseAdmin
      .from("growth_discovery_candidates")
      .select(
        "id, source_name, source_id, run_id, title, source_url, published_at, relevance_score, matched_terms, closing_date, closing_status, excerpt, candidate_data, review_status, review_note, reviewed_by, reviewed_at, prospect_id, opportunity_id, first_seen_at, last_seen_at"
      )
      .order("relevance_score", { ascending: false })
      .order("last_seen_at", { ascending: false })
      .limit(100);

    if (requestedStatus) {
      query = query.eq("review_status", requestedStatus);
    }

    const { data, error } = await query;

    if (error) {
      console.error("Growth discovery candidates query failed:", error.message);
      return respond({ error: "Unable to load discovery candidates." }, 500);
    }

    return respond({ candidates: data ?? [] });
  } catch (error) {
    console.error(
      "Growth discovery candidates GET failed:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return respond({ error: "Unable to load discovery candidates." }, 500);
  }
}