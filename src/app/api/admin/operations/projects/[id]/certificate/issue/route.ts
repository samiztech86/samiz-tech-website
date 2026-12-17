import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/session";
import { issueOperationsProjectCertificate } from "@/lib/certificates/service";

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

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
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

    const result = await issueOperationsProjectCertificate(id);

    if (!result.success) {
      return respond({
        error: result.error,
        certificatePending: true,
      }, 409);
    }

    return respond({
      message: "Certificate issuance workflow processed.",
      certificate: result.certificate,
      certificateEmailStatus: result.emailStatus,
      ...(result.emailError ? { certificateEmailError: result.emailError } : {}),
    });
  } catch (error) {
    console.error(
      "Certificate recovery endpoint failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Unable to process certificate issuance." }, 500);
  }
}
