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

const types = [
  "rfq", "tender", "solar_installation", "electrical_installation",
  "backup_power", "energy_storage", "maintenance", "consultancy",
  "construction", "renovation", "other",
];

const intents = ["low", "potential", "strong", "high"];
const statuses = ["identified", "reviewing", "qualified", "quoted", "won", "lost", "expired", "rejected"];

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

function readText(body: Record<string, unknown>, key: string, max: number, required = false): string | null | undefined {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return required ? undefined : null;
  }
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim();
  if ((!cleaned && required) || cleaned.length > max) return undefined;
  return cleaned || null;
}

function validUrl(value: string | null) {
  if (!value) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const { data, error } = await supabaseAdmin
      .from("growth_opportunities")
      .select("id, prospect_id, opportunity_type, title, description, location, state, buying_intent, estimated_value, currency, source_url, discovered_at, status, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Growth opportunities query failed:", error.message);
      return respond({ error: "Unable to load opportunities." }, 500);
    }

    return respond({ opportunities: data ?? [] });
  } catch (error) {
    console.error("Growth opportunities GET failed:", error instanceof Error ? error.message : "Unknown error");
    return respond({ error: "Unable to load opportunities." }, 500);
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
    if (new TextEncoder().encode(raw).byteLength > 12_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }
    if (!isRecord(body)) return respond({ error: "Invalid request body." }, 400);

    const prospectId = readText(body, "prospect_id", 36, true);
    const type = readText(body, "opportunity_type", 40, true);
    const title = readText(body, "title", 200, true);
    const description = readText(body, "description", 5000);
    const location = readText(body, "location", 180);
    const state = readText(body, "state", 80);
    const intent = readText(body, "buying_intent", 20, true);
    const sourceUrl = readText(body, "source_url", 2000);
    const status = readText(body, "status", 20);
    const currency = readText(body, "currency", 3);

    if (!prospectId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(prospectId)) {
      return respond({ error: "Select a valid prospect." }, 400);
    }
    if (!type || !types.includes(type)) return respond({ error: "Select a valid opportunity type." }, 400);
    if (!title || title.length < 3) return respond({ error: "Enter an opportunity title." }, 400);
    if (description === undefined || location === undefined || state === undefined || sourceUrl === undefined) {
      return respond({ error: "One or more text fields are invalid or too long." }, 400);
    }
    if (!intent || !intents.includes(intent)) return respond({ error: "Select a valid buying intent." }, 400);
    if (status !== null && status !== undefined && !statuses.includes(status)) {
      return respond({ error: "Invalid opportunity status." }, 400);
    }
    if (currency !== null && currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
      return respond({ error: "Currency must be a three-letter code." }, 400);
    }
    if (!validUrl(sourceUrl)) return respond({ error: "Source URL must be HTTP or HTTPS." }, 400);

    let estimatedValue: number | null = null;
    if (body.estimated_value !== undefined && body.estimated_value !== null && body.estimated_value !== "") {
      estimatedValue = Number(body.estimated_value);
      if (!Number.isFinite(estimatedValue) || estimatedValue < 0 || estimatedValue > 1_000_000_000_000_000) {
        return respond({ error: "Enter a valid non-negative estimated value." }, 400);
      }
    }

    const { data, error } = await supabaseAdmin
      .from("growth_opportunities")
      .insert({
        prospect_id: prospectId,
        opportunity_type: type,
        title,
        description,
        location,
        state,
        buying_intent: intent,
        estimated_value: estimatedValue,
        currency: currency ?? "NGN",
        source_url: sourceUrl,
        status: status ?? "identified",
      })
      .select("id, prospect_id, opportunity_type, title, description, location, state, buying_intent, estimated_value, currency, source_url, discovered_at, status, created_at, updated_at")
      .single();

    if (error) {
      console.error("Growth opportunity insert failed:", error.message);
      if (error.code === "23503") return respond({ error: "The selected prospect does not exist." }, 400);
      return respond({ error: "Unable to create opportunity." }, 500);
    }

    return respond({ opportunity: data }, 201);
  } catch (error) {
    console.error("Growth opportunities POST failed:", error instanceof Error ? error.message : "Unknown error");
    return respond({ error: "Unable to create opportunity." }, 500);
  }
}