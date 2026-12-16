import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const PROJECT_FIELDS =
  "id, project_reference, client_name, client_company, client_email, client_phone, project_title, project_location, project_scope, contract_value, currency, status, installation_completed_at, commissioning_completed_at, handed_over_at, internal_notes, created_at, updated_at";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: RESPONSE_HEADERS,
  });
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
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function readRequiredString(
  input: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null {
  const value = input[key];

  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) return null;

  return trimmed;
}

function readOptionalString(
  input: Record<string, unknown>,
  key: string,
  maxLength: number,
): string | null | undefined {
  const value = input[key];

  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value !== "string") return undefined;

  const trimmed = value.trim();

  if (!trimmed) return null;
  if (trimmed.length > maxLength) return undefined;

  return trimmed;
}

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const { data, error } = await supabaseAdmin
      .from("operations_projects")
      .select(PROJECT_FIELDS)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Operations project list failed:", error.message);
      return respond({ error: "Unable to load projects." }, 500);
    }

    return respond({ projects: data ?? [] });
  } catch (error) {
    console.error(
      "Operations projects GET failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to load projects." }, 500);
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

    const contentType = request.headers.get("content-type") ?? "";

    if (!contentType.toLowerCase().startsWith("application/json")) {
      return respond(
        { error: "Content-Type must be application/json." },
        415,
      );
    }

    const contentLength = Number(
      request.headers.get("content-length") ?? "0",
    );

    if (Number.isFinite(contentLength) && contentLength > 16_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const rawBody = await request.text();

      if (new TextEncoder().encode(rawBody).byteLength > 16_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(rawBody);
    } catch {
      return respond(
        { error: "A valid JSON request body is required." },
        400,
      );
    }

    if (!isRecord(body)) {
      return respond({ error: "Invalid request body." }, 400);
    }
    const clientName = readRequiredString(body, "client_name", 150);
    const clientPhone = readRequiredString(body, "client_phone", 30);
    const projectTitle = readRequiredString(body, "project_title", 200);
    const projectLocation = readRequiredString(
      body,
      "project_location",
      250,
    );
    const projectScope = readRequiredString(body, "project_scope", 10_000);

    if (!clientName || clientName.length < 2) {
      return respond({ error: "Enter a valid client name." }, 400);
    }

    if (!clientPhone || clientPhone.length < 7) {
      return respond({ error: "Enter a valid client phone number." }, 400);
    }

    if (!projectTitle || projectTitle.length < 3) {
      return respond({ error: "Enter a valid project title." }, 400);
    }

    if (!projectLocation || projectLocation.length < 2) {
      return respond({ error: "Enter a valid project location." }, 400);
    }

    if (!projectScope || projectScope.length < 5) {
      return respond({ error: "Enter a valid project scope." }, 400);
    }

    const clientCompany = readOptionalString(body, "client_company", 200);
    const clientEmail = readOptionalString(body, "client_email", 254);
    const internalNotes = readOptionalString(body, "internal_notes", 5_000);

    if (
      clientCompany === undefined ||
      clientEmail === undefined ||
      internalNotes === undefined
    ) {
      return respond(
        { error: "One or more optional fields exceed their allowed length or have an invalid type." },
        400,
      );
    }

    if (
      clientEmail !== null &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)
    ) {
      return respond({ error: "Enter a valid client email address." }, 400);
    }

    let contractValue: number | null = null;

    if (
      body.contract_value !== undefined &&
      body.contract_value !== null &&
      body.contract_value !== ""
    ) {
      if (
        typeof body.contract_value !== "number" ||
        !Number.isFinite(body.contract_value) ||
        body.contract_value < 0 ||
        body.contract_value > 1_000_000_000_000_000
      ) {
        return respond({ error: "Enter a valid contract value." }, 400);
      }

      contractValue = body.contract_value;
    }

    const currency =
      body.currency === undefined ? "NGN" : body.currency;

    if (
      typeof currency !== "string" ||
      !/^[A-Z]{3}$/.test(currency)
    ) {
      return respond(
        { error: "Currency must be a three-letter uppercase code." },
        400,
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "create_operations_project",
      {
        p_client_name: clientName,
        p_client_company: clientCompany,
        p_client_email: clientEmail,
        p_client_phone: clientPhone,
        p_project_title: projectTitle,
        p_project_location: projectLocation,
        p_project_scope: projectScope,
        p_contract_value: contractValue,
        p_currency: currency,
        p_internal_notes: internalNotes,
        p_actor_reference: "Samiz Admin",
      },
    );

    if (error) {
      if (error.code === "23505") {
        return respond(
          { error: "A project reference could not be assigned. Please try again." },
          409,
        );
      }

      console.error("Operations project creation failed:", error.message);

      return respond(
        { error: "Unable to create the project. Check the project details and try again." },
        500,
      );
    }

    const project = Array.isArray(data) ? data[0] : data;

    if (!project) {
      return respond(
        { error: "Project creation did not return a project record." },
        500,
      );
    }

    return respond({ project }, 201);
  } catch (error) {
    console.error(
      "Operations projects POST failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to create the project." }, 500);
  }
}