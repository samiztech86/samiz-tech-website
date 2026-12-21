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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    if (!(await isAdminAuthenticated())) return respond({ error: "Authentication required." }, 401);
    if (!validOrigin(request)) return respond({ error: "Invalid request origin." }, 403);

    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return respond({ error: "Invalid opportunity ID." }, 400);
    }

    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
      return respond({ error: "Content-Type must be application/json." }, 415);
    }

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 12_000) return respond({ error: "Request is too large." }, 413);

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond({ error: "A valid JSON request body is required." }, 400);
    }
    if (!isRecord(body) || Object.keys(body).length === 0) return respond({ error: "Invalid request body." }, 400);

    const allowed = ["opportunity_type", "title", "description", "location", "state", "buying_intent", "estimated_value", "currency", "source_url", "status"];
    if (Object.keys(body).some((key) => !allowed.includes(key))) return respond({ error: "Unsupported field supplied." }, 400);

    const updates: Record<string, string | number | null> = {};

    for (const [key, value] of Object.entries(body)) {
      if (key === "opportunity_type") {
        if (typeof value !== "string" || !types.includes(value)) return respond({ error: "Invalid opportunity type." }, 400);
        updates[key] = value;
      } else if (key === "buying_intent") {
        if (typeof value !== "string" || !intents.includes(value)) return respond({ error: "Invalid buying intent." }, 400);
        updates[key] = value;
      } else if (key === "status") {
        if (typeof value !== "string" || !statuses.includes(value)) return respond({ error: "Invalid opportunity status." }, 400);
        updates[key] = value;
      } else if (key === "estimated_value") {
        if (value === null || value === "") {
          updates[key] = null;
        } else {
          const amount = Number(value);
          if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000_000_000) {
            return respond({ error: "Invalid estimated value." }, 400);
          }
          updates[key] = amount;
        }
      } else if (key === "currency") {
        if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) return respond({ error: "Invalid currency." }, 400);
        updates[key] = value;
      } else {
        const limits: Record<string, number> = {
          title: 200, description: 5000, location: 180, state: 80, source_url: 2000,
        };
        const max = limits[key];
        if (value !== null && typeof value !== "string") return respond({ error: `Invalid ${key}.` }, 400);
        const cleaned = typeof value === "string" ? value.trim() : "";
        if (cleaned.length > max || (key === "title" && cleaned.length < 3)) {
          return respond({ error: `Invalid ${key}.` }, 400);
        }
        if (key === "source_url" && cleaned) {
          try {
            if (!["http:", "https:"].includes(new URL(cleaned).protocol)) throw new Error("Invalid protocol");
          } catch {
            return respond({ error: "Source URL must be HTTP or HTTPS." }, 400);
          }
        }
        updates[key] = cleaned || null;
      }
    }

    const { data, error } = await supabaseAdmin
      .from("growth_opportunities")
      .update(updates)
      .eq("id", id)
      .select("id, prospect_id, opportunity_type, title, description, location, state, buying_intent, estimated_value, currency, source_url, discovered_at, status, created_at, updated_at")
      .maybeSingle();

    if (error) {
      console.error("Growth opportunity update failed:", error.message);
      return respond({ error: "Unable to update opportunity." }, 500);
    }
    if (!data) return respond({ error: "Opportunity not found." }, 404);

    return respond({ opportunity: data });
  } catch (error) {
    console.error("Growth opportunity PATCH failed:", error instanceof Error ? error.message : "Unknown error");
    return respond({ error: "Unable to update opportunity." }, 500);
  }
}