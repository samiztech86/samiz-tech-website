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

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: HEADERS,
  });
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const { id } = await context.params;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ) {
      return respond({ error: "Invalid project ID." }, 400);
    }

    const { data: project, error: projectError } =
      await supabaseAdmin
        .from("operations_projects")
        .select(
          "id, project_reference, client_name, client_company, client_email, client_phone, project_title, project_location, project_scope, contract_value, currency, status, installation_completed_at, commissioning_completed_at, handed_over_at, internal_notes, created_at, updated_at",
        )
        .eq("id", id)
        .maybeSingle();

    if (projectError) {
      console.error("Operations project detail failed:", projectError.message);
      return respond({ error: "Unable to load project." }, 500);
    }

    if (!project) {
      return respond({ error: "Project not found." }, 404);
    }

    const [
      equipmentResult,
      checklistResult,
      handoverResult,
      signoffResult,
      auditResult,
      certificateResult,
    ] = await Promise.all([
      supabaseAdmin
        .from("operations_project_equipment")
        .select(
          "id, equipment_category, equipment_name, manufacturer, model, serial_number, quantity, capacity_rating, installation_location, warranty_start_date, warranty_end_date, notes, created_at, updated_at",
        )
        .eq("project_id", id)
        .order("created_at", { ascending: false }),

      supabaseAdmin
        .from("operations_checklist_items")
        .select(
          "id, checklist_stage, item_description, status, completed_by, completed_at, evidence_path, notes, sort_order, created_at, updated_at",
        )
        .eq("project_id", id)
        .order("sort_order", { ascending: true }),

      supabaseAdmin
        .from("operations_handover_requests")
        .select(
          "id, status, recipient_name, recipient_email, expires_at, revoked_at, accepted_at, created_at, created_by",
        )
        .eq("project_id", id)
        .order("created_at", { ascending: false }),

      supabaseAdmin
        .from("operations_signoffs")
        .select(
          "id, handover_request_id, signer_name, signer_email, acceptance_confirmed, client_observations, signed_at",
        )
        .eq("project_id", id)
        .order("signed_at", { ascending: false }),

      supabaseAdmin
        .from("operations_audit_events")
        .select(
          "id, event_type, actor_type, actor_reference, description, metadata, created_at",
        )
        .eq("project_id", id)
        .order("created_at", { ascending: false })
        .limit(100),

      supabaseAdmin
        .from("operations_project_certificates")
        .select(
          "id, certificate_number, project_reference, project_title, client_name, handover_date, issued_at, issuer_name, signatory_name, signatory_title",
        )
        .eq("project_id", id)
        .maybeSingle(),
    ]);

    const results = [
      equipmentResult,
      checklistResult,
      handoverResult,
      signoffResult,
      auditResult,
      certificateResult,
    ];

    const failed = results.find((result) => result.error);

    if (failed?.error) {
      console.error(
        "Operations project records failed:",
        failed.error.message,
      );
      return respond(
        { error: "Unable to load all project records." },
        500,
      );
    }

    const certificate = certificateResult.data ?? null;
    let certificateEmailDelivery = null;

    if (certificate) {
      const { data: delivery, error: deliveryError } = await supabaseAdmin
        .from("operations_certificate_email_deliveries")
        .select("status, attempt_count, last_attempt_at, sent_at, last_error")
        .eq("certificate_id", certificate.id)
        .maybeSingle();

      if (deliveryError) {
        console.error(
          "Certificate email delivery status could not be loaded:",
          deliveryError.message,
        );
        return respond(
          { error: "Unable to load certificate delivery status." },
          500,
        );
      }

      certificateEmailDelivery = delivery;
    }

    return respond({
      project,
      equipment: equipmentResult.data ?? [],
      checklist: checklistResult.data ?? [],
      handoverRequests: handoverResult.data ?? [],
      signoffs: signoffResult.data ?? [],
      auditEvents: auditResult.data ?? [],
      certificate,
      certificateEmailDelivery,
    });
  } catch (error) {
    console.error(
      "Operations project detail API failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to load project details." }, 500);
  }
}

const SCOPE_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validScopeOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    if (!validScopeOrigin(request)) {
      return respond({ error: "Invalid request origin." }, 403);
    }

    const { id } = await context.params;

    if (!SCOPE_UUID_PATTERN.test(id)) {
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

    if (Number.isFinite(contentLength) && contentLength > 16_000) {
      return respond({ error: "Request is too large." }, 413);
    }

    let body: unknown;

    try {
      const raw = await request.text();

      if (new TextEncoder().encode(raw).byteLength > 16_000) {
        return respond({ error: "Request is too large." }, 413);
      }

      body = JSON.parse(raw);
    } catch {
      return respond(
        { error: "A valid JSON request body is required." },
        400,
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return respond({ error: "Invalid request body." }, 400);
    }

    const payload = body as Record<string, unknown>;
    const expectedScope = payload.expected_scope;
    const newScope = payload.new_scope;

    if (
      typeof expectedScope !== "string" ||
      typeof newScope !== "string"
    ) {
      return respond(
        { error: "Both expected_scope and new_scope are required." },
        400,
      );
    }

    if (
      expectedScope.trim().length < 3 ||
      expectedScope.length > 5000 ||
      newScope.trim().length < 3 ||
      newScope.length > 5000
    ) {
      return respond(
        { error: "Project scope must contain between 3 and 5,000 characters." },
        400,
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "update_operations_project_scope",
      {
        p_project_id: id,
        p_expected_scope: expectedScope,
        p_new_scope: newScope,
        p_actor_reference: "admin-session",
      },
    );

    if (error) {
      const message = error.message ?? "";

      if (message.includes("PROJECT_NOT_FOUND")) {
        return respond({ error: "Project not found." }, 404);
      }

      if (message.includes("PROJECT_SCOPE_CONFLICT")) {
        return respond(
          {
            error: "The project scope changed since you opened the editor. Reload the workspace and review the latest scope.",
          },
          409,
        );
      }

      if (message.includes("PROJECT_SCOPE_UNCHANGED")) {
        return respond(
          { error: "The proposed scope is unchanged." },
          400,
        );
      }

      console.error("Project scope update failed:", message);
      return respond(
        { error: "Unable to update project scope." },
        500,
      );
    }

    return respond({ project: data });
  } catch (error) {
    console.error(
      "Project scope PATCH failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond({ error: "Unable to update project scope." }, 500);
  }
}
