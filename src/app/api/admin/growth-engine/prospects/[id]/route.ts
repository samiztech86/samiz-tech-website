import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const FIELDS = [
  "id, entity_type, display_name, company_name, industry, segment, location, state, lifecycle_status, qualification_level, priority, source_type, source_url, notes, created_at",
];

const limits: Record<string, number> = {
  display_name: 180,
  company_name: 180,
  industry: 120,
  segment: 120,
  location: 180,
  state: 80,
  source_type: 80,
  source_url: 2000,
  notes: 5000,
};

const allowedFields = [
  "entity_type",
  ...Object.keys(limits),
  "qualification_level",
  "priority",
];

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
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
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    const { id } = await context.params;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return respond({ error: "Invalid prospect ID." }, 400);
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

    if (!isRecord(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const keys = Object.keys(body);
    if (keys.length === 0 || keys.some((key) => !allowedFields.includes(key))) {
      return respond({ error: "No valid fields supplied, or an unsupported field was included." }, 400);
    }

    const updates: Record<string, string | null> = {};

    for (const key of keys) {
      const value = body[key];

      if (key === "entity_type") {
        if (value !== "business" && value !== "individual") {
          return respond({ error: "Invalid prospect type." }, 400);
        }
        updates[key] = value;
        continue;
      }

      if (key === "qualification_level") {
        if (typeof value !== "string" || !["unqualified", "potential", "strong", "high_intent"].includes(value)) {
          return respond({ error: "Invalid qualification level." }, 400);
        }
        updates[key] = value;
        continue;
      }

      if (key === "priority") {
        if (typeof value !== "string" || !["low", "normal", "high", "urgent"].includes(value)) {
          return respond({ error: "Invalid priority." }, 400);
        }
        updates[key] = value;
        continue;
      }

      const max = limits[key];
      if (value !== null && typeof value !== "string") {
        return respond({ error: `Invalid value for ${key}.` }, 400);
      }

      const cleaned = typeof value === "string" ? value.trim() : "";
      if (cleaned.length > max) {
        return respond({ error: `${key} exceeds its maximum length.` }, 400);
      }

      if (key === "display_name" && cleaned.length < 2) {
        return respond({ error: "Enter a valid prospect name." }, 400);
      }

      if (key === "source_url" && cleaned) {
        try {
          const url = new URL(cleaned);
          if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid protocol");
        } catch {
          return respond({ error: "Source URL must be a valid HTTP or HTTPS URL." }, 400);
        }
      }

      updates[key] = cleaned || null;
    }

    if (updates.qualification_level) {
      updates.lifecycle_status = updates.qualification_level === "unqualified" ? "discovered" : "qualified";
    }

    const { data, error } = await supabaseAdmin
      .from("growth_prospects")
      .update(updates)
      .eq("id", id)
      .select(FIELDS[0])
      .maybeSingle();

    if (error) {
      console.error("Growth prospect update failed:", error.message);
      return respond({ error: "Unable to update prospect." }, 500);
    }

    if (!data) {
      return respond({ error: "Prospect not found." }, 404);
    }

    return respond({ prospect: data });
  } catch (error) {
    console.error(
      "Growth prospect PATCH failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to update prospect." }, 500);
  }
}