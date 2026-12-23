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

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const sourcesResult = await supabaseAdmin
      .from("growth_discovery_sources")
      .select("*")
      .order("source_name", { ascending: true });

    if (sourcesResult.error) {
      console.error("Growth discovery sources query failed:", sourcesResult.error.message);
      return respond({ error: "Unable to load discovery sources." }, 500);
    }

    const sources = sourcesResult.data ?? [];
    const sourceIds = sources.map((source) => source.id);

    let runs: Array<Record<string, unknown>> = [];

    if (sourceIds.length > 0) {
      const runsResult = await supabaseAdmin
        .from("growth_discovery_source_runs")
        .select("id, source_id, agent_run_id, scan_status, started_at, finished_at, duration_ms, records_fetched, candidates_accepted, diagnostics, error_message, created_at")
        .in("source_id", sourceIds)
        .order("created_at", { ascending: false })
        .limit(200);

      if (runsResult.error) {
        console.error("Growth discovery source runs query failed:", runsResult.error.message);
        return respond({ error: "Unable to load source scan history." }, 500);
      }

      runs = (runsResult.data ?? []) as Array<Record<string, unknown>>;
    }

    const runsBySource = new Map<string, Array<Record<string, unknown>>>();

    for (const run of runs) {
      const sourceId = String(run.source_id);
      const existing = runsBySource.get(sourceId) ?? [];
      if (existing.length < 5) existing.push(run);
      runsBySource.set(sourceId, existing);
    }

    const enrichedSources = sources.map((source) => {
      const sourceRuns = runs
        .filter((run) => String(run.source_id) === String(source.id));
      const successfulRuns = sourceRuns.filter(
        (run) => run.scan_status === "succeeded",
      );
      const failedRuns = sourceRuns.filter(
        (run) => run.scan_status === "failed",
      );

      return {
        ...source,
        last_attempt_at: sourceRuns[0]?.finished_at ?? source.last_attempt_at,
        last_success_at: successfulRuns[0]?.finished_at ?? source.last_success_at,
        total_attempts: sourceRuns.length,
        total_successes: successfulRuns.length,
        total_failures: failedRuns.length,
        total_records_fetched: successfulRuns.reduce(
          (total, run) => total + Number(run.records_fetched ?? 0), 0,
        ),
        total_candidates_accepted: successfulRuns.reduce(
          (total, run) => total + Number(run.candidates_accepted ?? 0), 0,
        ),
        recent_runs: (runsBySource.get(source.id) ?? []).slice(0, 5),
      };
    });

    return respond({
      sources: enrichedSources,
      summary: {
        total: sources.length,
        enabled: sources.filter((source) => source.is_enabled).length,
        disabled: sources.filter((source) => !source.is_enabled).length,
        failing: sources.filter((source) => (source.consecutive_failures ?? 0) > 0).length,
      },
    });
  } catch (error) {
    console.error(
      "Growth discovery sources failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to load discovery sources." }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      typeof body.source_key !== "string" ||
      !/^[a-z0-9_]+$/.test(body.source_key) ||
      typeof body.enabled !== "boolean"
    ) {
      return respond({ error: "A valid source_key and enabled boolean are required." }, 400);
    }

    const updateResult = await supabaseAdmin
      .from("growth_discovery_sources")
      .update({
        is_enabled: body.enabled,
        updated_at: new Date().toISOString(),
      })
      .eq("source_key", body.source_key)
      .select("id, source_key, source_name, is_enabled, updated_at")
      .maybeSingle();

    if (updateResult.error) {
      console.error("Growth discovery source update failed:", updateResult.error.message);
      return respond({ error: "Unable to update discovery source." }, 500);
    }

    if (!updateResult.data) {
      return respond({ error: "Discovery source not found." }, 404);
    }

    return respond({ source: updateResult.data });
  } catch (error) {
    console.error(
      "Growth discovery source update failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to update discovery source." }, 500);
  }
}
