import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string }>;
};

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: HEADERS });
}

function validOrigin(request: NextRequest): boolean {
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

function optionalString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null | undefined {
  const value = body[key];

  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;

  const trimmed = value.trim();

  if (!trimmed) return null;
  if (trimmed.length > maxLength) return undefined;

  return trimmed;
}

function validDate(value: string | null | undefined): boolean {
  if (value === null) return true;
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateEquipment(value: unknown, index: number) {
  if (!isRecord(value)) {
    return { error: `Row ${index + 1}: invalid equipment record.` };
  }

  const category = optionalString(value, "equipment_category", 100);
  const name = optionalString(value, "equipment_name", 180);
  const manufacturer = optionalString(value, "manufacturer", 180);
  const model = optionalString(value, "model", 180);
  const serial = optionalString(value, "serial_number", 180);
  const capacity = optionalString(value, "capacity_rating", 100);
  const location = optionalString(value, "installation_location", 250);
  const notes = optionalString(value, "notes", 2000);
  const warrantyStart = optionalString(value, "warranty_start_date", 10);
  const warrantyEnd = optionalString(value, "warranty_end_date", 10);

  if (
    [
      category, name, manufacturer, model, serial,
      capacity, location, notes, warrantyStart, warrantyEnd,
    ].some((field) => field === undefined)
  ) {
    return {
      error: `Row ${index + 1}: one or more fields have invalid types or exceed their allowed lengths.`,
    };
  }

  if (!category || category.length < 2) {
    return { error: `Row ${index + 1}: enter a valid equipment category.` };
  }

  if (!name || name.length < 2) {
    return { error: `Row ${index + 1}: enter a valid equipment name.` };
  }

  const quantity = value.quantity === undefined || value.quantity === null
    ? 1
    : value.quantity;

  if (
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 1_000_000
  ) {
    return { error: `Row ${index + 1}: quantity must be a positive number.` };
  }

  if (!validDate(warrantyStart) || !validDate(warrantyEnd)) {
    return {
      error: `Row ${index + 1}: enter valid warranty dates in YYYY-MM-DD format.`,
    };
  }

  if (warrantyStart && warrantyEnd && warrantyEnd < warrantyStart) {
    return {
      error: `Row ${index + 1}: warranty end date cannot precede its start date.`,
    };
  }

  return {
    values: {
      equipment_category: category,
      equipment_name: name,
      manufacturer,
      model,
      serial_number: serial,
      quantity,
      capacity_rating: capacity,
      installation_location: location,
      warranty_start_date: warrantyStart,
      warranty_end_date: warrantyEnd,
      notes,
    },
  };
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    const { id } = await context.params;

    if (!UUID_PATTERN.test(id)) {
      return respond({ error: "Invalid project ID." }, 400);
    }

    const contentType = request.headers.get("content-type") ?? "";

    if (!contentType.toLowerCase().startsWith("application/json")) {
      return respond(
        { error: "Content-Type must be application/json." },
        400,
      );
    }

    const contentLength = Number(
      request.headers.get("content-length") ?? "0",
    );

    if (Number.isFinite(contentLength) && contentLength > 128_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const raw = await request.text();

      if (new TextEncoder().encode(raw).byteLength > 128_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(raw);
    } catch {
      return respond(
        { error: "A valid JSON request body is required." },
        400,
      );
    }

    if (!isRecord(body) || !Array.isArray(body.items)) {
      return respond(
        { error: "Submit an items array containing the equipment records." },
        400,
      );
    }

    if (body.items.length < 1 || body.items.length > 100) {
      return respond(
        { error: "Submit between 1 and 100 equipment records per batch." },
        400,
      );
    }

    const items = [];

    for (let index = 0; index < body.items.length; index += 1) {
      const validated = validateEquipment(body.items[index], index);

      if ("error" in validated) {
        return respond({ error: validated.error }, 400);
      }

      items.push(validated.values);
    }

    const { data, error } = await supabaseAdmin.rpc(
      "add_operations_project_equipment_batch",
      {
        p_project_id: id,
        p_equipment_items: items,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      console.error("Equipment batch registration failed:", error.message);
      return respond(
        {
          error: "Unable to register the equipment batch. No partial batch was saved. Check the supplied details and try again.",
        },
        400,
      );
    }

    return respond(
      {
        message: "Equipment batch registered successfully.",
        count: Array.isArray(data) ? data.length : items.length,
        equipment: data,
      },
      201,
    );
  } catch (error) {
    console.error(
      "Equipment batch POST failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to register the equipment batch." }, 500);
  }
}