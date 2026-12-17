import { createHash } from "node:crypto";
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

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: HEADERS });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    if (!(await isAdminAuthenticated())) {
      return errorResponse("Authentication required.", 401);
    }

    const { id } = await context.params;
    if (!UUID_PATTERN.test(id)) {
      return errorResponse("Invalid project ID.", 400);
    }

    const { data: certificate, error } = await supabaseAdmin
      .from("operations_project_certificates")
      .select("certificate_number, storage_bucket, storage_path, pdf_sha256")
      .eq("project_id", id)
      .maybeSingle();

    if (error || !certificate) {
      return errorResponse("No issued certificate was found for this project.", 404);
    }

    const { data: file, error: downloadError } = await supabaseAdmin.storage
      .from(certificate.storage_bucket)
      .download(certificate.storage_path);

    if (downloadError || !file) {
      return errorResponse("The archived certificate PDF could not be retrieved.", 503);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const actualHash = createHash("sha256").update(bytes).digest("hex");

    if (actualHash !== certificate.pdf_sha256) {
      console.error("Certificate PDF integrity check failed:", certificate.certificate_number);
      return errorResponse("Certificate archive integrity verification failed.", 503);
    }

    const filename = `${String(certificate.certificate_number).replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`;

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error(
      "Certificate PDF download failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return errorResponse("Unable to download the certificate PDF.", 500);
  }
}
