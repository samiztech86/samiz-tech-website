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

async function readBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().startsWith("application/json")) {
    return { error: "Content-Type must be application/json." };
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");

  if (Number.isFinite(contentLength) && contentLength > 16_000) {
    return { error: "Request is too large." };
  }

  try {
    const raw = await request.text();

    if (new TextEncoder().encode(raw).byteLength > 16_000) {
      return { error: "Request is too large." };
    }

    const body: unknown = JSON.parse(raw);

    if (!isRecord(body)) {
      return { error: "Invalid request body." };
    }

    return { body };
  } catch {
    return { error: "A valid JSON request body is required." };
  }
}

function validateEquipment(body: Record<string, unknown>) {
  const category = optionalString(body, "equipment_category", 100);
  const name = optionalString(body, "equipment_name", 180);
  const manufacturer = optionalString(body, "manufacturer", 180);
  const model = optionalString(body, "model", 180);
  const serial = optionalString(body, "serial_number", 180);
  const capacity = optionalString(body, "capacity_rating", 100);
  const location = optionalString(body, "installation_location", 250);
  const notes = optionalString(body, "notes", 2000);
  const warrantyStart = optionalString(body, "warranty_start_date", 10);
  const warrantyEnd = optionalString(body, "warranty_end_date", 10);

  const optionalValues = [
    category, name, manufacturer, model, serial,
    capacity, location, notes, warrantyStart, warrantyEnd,
  ];

  if (optionalValues.some((value) => value === undefined)) {
    return { error: "One or more equipment fields have invalid types or exceed their allowed lengths." };
  }

  if (!category || category.length < 2) {
    return { error: "Enter a valid equipment category." };
  }

  if (!name || name.length < 2) {
    return { error: "Enter a valid equipment name." };
  }

  const quantity = body.quantity === undefined || body.quantity === null
    ? 1
    : body.quantity;

  if (
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 1_000_000
  ) {
    return { error: "Quantity must be a positive number." };
  }

  if (!validDate(warrantyStart) || !validDate(warrantyEnd)) {
    return { error: "Enter valid warranty dates in YYYY-MM-DD format." };
  }

  if (
    warrantyStart &&
    warrantyEnd &&
    warrantyEnd < warrantyStart
  ) {
    return { error: "Warranty end date cannot be earlier than warranty start date." };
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

type RouteContext = {
  params: Promise<{ id: string; equipmentId: string }>;
};

export async function PATCH(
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

    const { id, equipmentId } = await context.params;

    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(equipmentId)) {
      return respond({ error: "Invalid project or equipment ID." }, 400);
    }

    const parsed = await readBody(request);

    if ("error" in parsed) {
      return respond({ error: parsed.error }, 400);
    }

    const validated = validateEquipment(parsed.body);

    if ("error" in validated) {
      return respond({ error: validated.error }, 400);
    }

    const { data, error } = await supabaseAdmin.rpc(
      "update_operations_project_equipment",
      {
        p_project_id: id,
        p_equipment_id: equipmentId,
        p_equipment_category: validated.values.equipment_category,
        p_equipment_name: validated.values.equipment_name,
        p_manufacturer: validated.values.manufacturer,
        p_model: validated.values.model,
        p_serial_number: validated.values.serial_number,
        p_quantity: validated.values.quantity,
        p_capacity_rating: validated.values.capacity_rating,
        p_installation_location: validated.values.installation_location,
        p_warranty_start_date: validated.values.warranty_start_date,
        p_warranty_end_date: validated.values.warranty_end_date,
        p_notes: validated.values.notes,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      console.error("Equipment update failed:", error.message);
      return respond({ error: "Unable to update equipment. Check the supplied details and try again." }, 400);
    }

    return respond({ equipment: data });
  } catch (error) {
    console.error(
      "Equipment PATCH failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to update equipment." }, 500);
  }
}