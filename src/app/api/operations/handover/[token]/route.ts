import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const responseHeaders = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function respond(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: responseHeaders,
  });
}

function validApplicationOrigin(request: NextRequest): boolean {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  const suppliedOrigin = request.headers.get("origin");

  if (!configured || !suppliedOrigin) return false;

  try {
    const expected = new URL(configured);
    const supplied = new URL(suppliedOrigin);

    if (supplied.origin === expected.origin) {
      return expected.protocol === "https:";
    }

    const isDevelopment = process.env.NODE_ENV === "development";
    const isLoopback =
      supplied.hostname === "localhost" ||
      supplied.hostname === "127.0.0.1";

    return Boolean(
      isDevelopment &&
      isLoopback &&
      supplied.protocol === "http:" &&
      supplied.origin === new URL(request.url).origin
    );
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  try {
    if (!validApplicationOrigin(request)) {
      return respond({ error: "Request origin is not permitted." }, 403);
    }

    const { token } = await context.params;

    if (!/^[a-f0-9]{64}$/.test(token)) {
      return respond({ error: "This handover invitation is unavailable." }, 404);
    }

    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .includes("application/json")
    ) {
      return respond({ error: "A JSON request is required." }, 415);
    }

    const contentLength = Number(
      request.headers.get("content-length") || "0",
    );

    if (contentLength > 200_000) {
      return respond({ error: "The submission is too large." }, 413);
    }

    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > 200_000) {
      return respond({ error: "The submission is too large." }, 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return respond({ error: "Invalid submission data." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond({ error: "Invalid submission data." }, 400);
    }

    const input = body as Record<string, unknown>;

    const signerName =
      typeof input.signer_name === "string"
        ? input.signer_name.trim()
        : "";

    const signerEmail =
      typeof input.signer_email === "string"
        ? input.signer_email.trim().toLowerCase()
        : null;

    const observations =
      typeof input.client_observations === "string"
        ? input.client_observations.trim()
        : null;

    const signature =
      typeof input.signature_data_url === "string"
        ? input.signature_data_url
        : "";

    if (signerName.length < 2 || signerName.length > 150) {
      return respond({ error: "Enter a valid signer name." }, 400);
    }

    if (
      signerEmail &&
      (
        signerEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signerEmail)
      )
    ) {
      return respond({ error: "Enter a valid email address." }, 400);
    }

    if (observations && observations.length > 5000) {
      return respond({ error: "Observations are too long." }, 400);
    }

    if (input.acceptance_confirmed !== true) {
      return respond({ error: "Acceptance confirmation is required." }, 400);
    }

    if (
      signature.length < 100 ||
      signature.length > 150000 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(signature)
    ) {
      return respond({ error: "A valid PNG signature is required." }, 400);
    }

    const tokenHash = createHash("sha256")
      .update(token, "utf8")
      .digest("hex");

    const userAgent = (
      request.headers.get("user-agent") || ""
    ).slice(0, 1000);

    const { data, error } = await supabaseAdmin.rpc(
      "accept_operations_handover",
      {
        p_token_hash: tokenHash,
        p_signer_name: signerName,
        p_signer_email: signerEmail,
        p_acceptance_confirmed: true,
        p_signature_data_url: signature,
        p_client_observations: observations,
        p_user_agent: userAgent || null,
      },
    );

    if (error) {
      console.error("Public handover acceptance failed:", error.message);

      return respond(
        {
          error:
            "The handover could not be accepted. The invitation may be expired, unavailable, or the submitted details may need correction.",
        },
        409,
      );
    }

    return respond(
      {
        success: true,
        message: "Handover acceptance recorded.",
        result: Array.isArray(data) ? data[0] ?? null : data,
      },
      200,
    );
  } catch (error) {
    console.error(
      "Public handover submission error:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return respond(
      { error: "Unable to process the handover submission." },
      500,
    );
  }
}