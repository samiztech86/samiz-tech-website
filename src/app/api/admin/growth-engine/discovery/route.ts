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

export async function POST(request: NextRequest) {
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

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body) ||
      (body as Record<string, unknown>).scope !== "Nigeria"
    ) {
      return respond({ error: "Nigeria is the required discovery scope." }, 400);
    }

    const scope = "Nigeria" as const;
    const day = new Date().toISOString().slice(0, 10);
    const baseIdempotencyKey = `market-discovery:${day}:${scope.toLowerCase()}`;
    const idempotencyKey = baseIdempotencyKey;

    const payload = {
      scope,
      country: "Nigeria",
      segments: [
        "facility_management",
        "property_developers_and_managers",
        "electrical_contractors_and_consultants",
        "solar_epc_and_installers",
        "commercial_and_industrial_buyers",
        "homeowners_and_landlords",
        "private_project_owners",
      ],
      priorities: [
        "public_rfq",
        "tender",
        "quotation_request",
        "announced_project",
        "explicit_installation_requirement",
        "maintenance_requirement",
      ],
      require_source_evidence: true,
      create_prospects_automatically: false,
      outbound_messaging_enabled: false,
    };

    const { data, error } = await supabaseAdmin
      .from("growth_jobs")
      .insert({
        job_type: "market_discovery",
        status: "queued",
        priority: 50,
        payload,
        idempotency_key: idempotencyKey,
        max_attempts: 3,
      })
      .select("id, job_type, status, priority, created_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        const { data: existing, error: lookupError } = await supabaseAdmin
          .from("growth_jobs")
          .select("id, job_type, status, priority, created_at")
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

        if (lookupError) {
          console.error("Growth discovery duplicate lookup failed:", lookupError.message);
          return respond({ error: "Unable to verify the existing discovery job." }, 500);
        }

        if (existing && ["queued", "processing"].includes(existing.status)) {
          return respond({
            message: "A discovery job is already active for this scope.",
            job: existing,
            duplicate: true,
          }, 200);
        }

        const retryKey = `${baseIdempotencyKey}:run:${crypto.randomUUID()}`;
        const { data: retry, error: retryError } = await supabaseAdmin
          .from("growth_jobs")
          .insert({
            job_type: "market_discovery",
            status: "queued",
            priority: 50,
            payload,
            idempotency_key: retryKey,
            max_attempts: 3,
          })
          .select("id, job_type, status, priority, created_at")
          .single();

        if (retryError) {
          console.error("Growth discovery retry enqueue failed:", retryError.message);
          return respond({ error: "Unable to queue a fresh discovery run." }, 500);
        }

        return respond({
          message: "A fresh discovery job has been queued.",
          job: retry,
          duplicate: false,
        }, 202);
      }

      console.error("Growth discovery enqueue failed:", error.message);
      return respond({ error: "Unable to queue discovery." }, 500);
    }

    return respond({
      message: "Discovery job queued. A worker must process it before any prospects are discovered.",
      job: data,
      duplicate: false,
    }, 202);
  } catch (error) {
    console.error(
      "Growth discovery enqueue failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to queue discovery." }, 500);
  }
}
