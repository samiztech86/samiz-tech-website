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

function readText(
  body: Record<string, unknown>,
  key: string,
  max: number,
  required = false,
): string | null | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return required ? undefined : null;
  }
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if ((!text && required) || text.length > max) return undefined;
  return text || null;
}

const entityTypes = ["business", "individual"];
const qualificationLevels = ["unqualified", "potential", "strong", "high_intent"];
const priorities = ["low", "normal", "high", "urgent"];

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const [
      totalResult,
      qualifiedResult,
      highIntentResult,
      opportunityResult,
      recentResult,
    ] = await Promise.all([
      supabaseAdmin.from("growth_prospects").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("growth_prospects").select("id", { count: "exact", head: true }).in("qualification_level", ["potential", "strong", "high_intent"]),
      supabaseAdmin.from("growth_prospects").select("id", { count: "exact", head: true }).eq("qualification_level", "high_intent"),
      supabaseAdmin.from("growth_opportunities").select("id", { count: "exact", head: true }).in("status", ["identified", "reviewing", "qualified", "quoted"]),
      supabaseAdmin.from("growth_prospects").select("id, entity_type, display_name, company_name, industry, segment, location, state, lifecycle_status, qualification_level, priority, buyer_score, source_type, source_url, notes, created_at").order("created_at", { ascending: false }).limit(100),
    ]);

    const failure = [totalResult, qualifiedResult, highIntentResult, opportunityResult, recentResult].find((result) => result.error);
    if (failure?.error) {
      console.error("Growth Engine dashboard query failed:", failure.error.message);
      return respond({ error: "Unable to load Growth Engine data. Confirm the Growth Engine migration has been applied." }, 500);
    }

    return respond({
      metrics: {
        totalProspects: totalResult.count ?? 0,
        qualifiedProspects: qualifiedResult.count ?? 0,
        highIntentProspects: highIntentResult.count ?? 0,
        openOpportunities: opportunityResult.count ?? 0,
      },
      prospects: recentResult.data ?? [],
    });
  } catch (error) {
    console.error("Growth Engine GET failed:", error instanceof Error ? error.message : "Unknown error");
    return respond({ error: "Unable to load Growth Engine data." }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }
    if (!validOrigin(request)) return respond({ error: "Invalid request origin." }, 403);

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 16_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }
    if (!isRecord(body)) return respond({ error: "Invalid request body." }, 400);

    const entityType = readText(body, "entity_type", 20, true);
    const displayName = readText(body, "display_name", 180, true);
    const companyName = readText(body, "company_name", 180);
    const industry = readText(body, "industry", 120);
    const segment = readText(body, "segment", 120);
    const location = readText(body, "location", 180);
    const state = readText(body, "state", 80);
    const sourceType = readText(body, "source_type", 80);
    const sourceUrl = readText(body, "source_url", 2_000);
    const notes = readText(body, "notes", 5_000);
    const qualification = readText(body, "qualification_level", 30);
    const priority = readText(body, "priority", 20);

    if (!entityType || !entityTypes.includes(entityType)) return respond({ error: "Choose business or individual." }, 400);
    if (!displayName || displayName.length < 2) return respond({ error: "Enter a valid prospect name." }, 400);
    if (companyName === undefined || industry === undefined || segment === undefined || location === undefined || state === undefined || sourceType === undefined || sourceUrl === undefined || notes === undefined) {
      return respond({ error: "One or more fields are invalid or too long." }, 400);
    }
    if (qualification === undefined || qualification === null || !qualificationLevels.includes(qualification)) return respond({ error: "Invalid qualification level." }, 400);
    if (priority === undefined || priority === null || !priorities.includes(priority)) return respond({ error: "Invalid priority." }, 400);

    if (sourceUrl) {
      try {
        const url = new URL(sourceUrl);
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid protocol");
      } catch {
        return respond({ error: "Source URL must be a valid HTTP or HTTPS URL." }, 400);
      }
    }

    const dedupeKey = `manual:${entityType}:${displayName.toLowerCase().replace(/\s+/g, " ")}:${(location ?? "").toLowerCase()}`;

    const { data, error } = await supabaseAdmin
      .from("growth_prospects")
      .insert({
        entity_type: entityType,
        display_name: displayName,
        company_name: companyName,
        industry,
        segment,
        location,
        state,
        source_type: sourceType,
        source_url: sourceUrl,
        notes,
        qualification_level: qualification,
        priority,
        lifecycle_status: qualification === "unqualified" ? "discovered" : "qualified",
        dedupe_key: dedupeKey,
      })
      .select("id, entity_type, display_name, company_name, industry, segment, location, state, lifecycle_status, qualification_level, priority, buyer_score, source_type, source_url, notes, created_at")
      .single();

    if (error) {
      if (error.code === "23505") return respond({ error: "A prospect with the same name and location is already registered." }, 409);
      console.error("Growth prospect insert failed:", error.message);
      return respond({ error: "Unable to create prospect." }, 500);
    }

    return respond({ prospect: data }, 201);
  } catch (error) {
    console.error("Growth Engine POST failed:", error instanceof Error ? error.message : "Unknown error");
    return respond({ error: "Unable to create prospect." }, 500);
  }
}
