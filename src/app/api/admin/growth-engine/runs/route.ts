import { NextResponse } from "next/server";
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

function mapStatus(status: string) {
  if (status === "running") return "processing";
  return status;
}

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const [runsResult, jobsResult] = await Promise.all([
      supabaseAdmin
        .from("growth_agent_runs")
        .select("id, status, started_at, finished_at, created_at, records_processed, summary, error_message, metadata")
        .eq("agent_type", "market_discovery")
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("growth_jobs")
        .select("id, status, created_at, claimed_at, completed_at, updated_at, last_error, attempts")
        .eq("job_type", "market_discovery")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (runsResult.error) {
      console.error("Growth discovery history runs query failed:", runsResult.error.message);
      return respond({ error: "Unable to load discovery run history." }, 500);
    }

    if (jobsResult.error) {
      console.error("Growth discovery history jobs query failed:", jobsResult.error.message);
      return respond({ error: "Unable to load discovery job history." }, 500);
    }

    const jobs = jobsResult.data ?? [];
    const jobsById = new Map(jobs.map((job) => [job.id, job]));
    const includedJobIds = new Set<string>();

    const history = (runsResult.data ?? []).map((run) => {
      const metadata =
        run.metadata && typeof run.metadata === "object" && !Array.isArray(run.metadata)
          ? run.metadata as Record<string, unknown>
          : {};
      const jobId = typeof metadata.job_id === "string" ? metadata.job_id : null;
      const job = jobId ? jobsById.get(jobId) : undefined;

      if (jobId && job) includedJobIds.add(jobId);

      return {
        id: run.id,
        job_id: jobId,
        created_at: run.created_at,
        started_at: run.started_at,
        finished_at: run.finished_at,
        status: mapStatus(run.status),
        job_status: job?.status ?? null,
        records_processed: run.records_processed ?? 0,
        summary: run.summary,
        error_message: run.error_message,
        counts: metadata.counts ?? {},
        sources: metadata.sources ?? [],
        source_errors: metadata.source_errors ?? {},
      };
    });

    for (const job of jobs) {
      if (includedJobIds.has(job.id)) continue;

      history.push({
        id: job.id,
        job_id: job.id,
        created_at: job.created_at,
        started_at: job.claimed_at,
        finished_at: job.completed_at,
        status: mapStatus(job.status),
        job_status: job.status,
        records_processed: 0,
        summary: job.status === "queued"
          ? "Discovery job is queued and waiting for a worker."
          : job.status === "processing"
            ? "Discovery job has been claimed by a worker."
            : null,
        error_message: job.last_error,
        counts: {},
        sources: [],
        source_errors: {},
      });
    }

    history.sort((a, b) =>
      Date.parse(b.started_at ?? b.created_at) - Date.parse(a.started_at ?? a.created_at),
    );

    return respond({ runs: history.slice(0, 50) });
  } catch (error) {
    console.error(
      "Growth discovery history failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to load discovery run history." }, 500);
  }
}