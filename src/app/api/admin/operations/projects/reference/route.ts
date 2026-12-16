import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: RESPONSE_HEADERS,
  });
}

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return respond({ error: "Authentication required." }, 401);
    }

    const { data, error } = await supabaseAdmin.rpc(
      "get_next_operations_project_reference",
    );

    if (error) {
      console.error("Project reference preview failed:", error.message);
      return respond(
        { error: "Unable to generate a project reference preview." },
        500,
      );
    }

    if (
      typeof data !== "string" ||
      !/^SMT-OPS-\d{4}-\d{3,}$/.test(data)
    ) {
      console.error("Project reference preview returned an invalid value.");
      return respond(
        { error: "Invalid project reference preview." },
        500,
      );
    }

    return respond({ project_reference: data });
  } catch (error) {
    console.error("Project reference preview error:", error);
    return respond(
      { error: "Unable to load the project reference preview." },
      500,
    );
  }
}