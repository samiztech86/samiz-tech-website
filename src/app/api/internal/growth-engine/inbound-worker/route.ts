import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function safeSecretMatch(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function normalizePhone(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  return digits.startsWith("+")
    ? "+" + digits.slice(1).replace(/\+/g, "")
    : digits.replace(/\+/g, "");
}

function scoreInboundBuyer(input: {
  sourceType: string;
  details: string;
  organization: string;
  quantity: unknown;
  location: string;
}) {
  let score = input.sourceType === "marketplace_quote_request" ? 70 : 35;

  if (input.organization) score += 5;
  if (input.details.length >= 80) score += 10;
  else if (input.details.length >= 30) score += 5;

  const quantity = Number(input.quantity);
  if (Number.isFinite(quantity) && quantity > 0) score += 10;
  if (input.location) score += 5;

  const signals = [
    /\b(budget|quotation|quote|procurement|purchase)\b/i,
    /\b(installation|install|supply|delivery|contract)\b/i,
    /\b(urgent|deadline|project|maintenance|upgrade)\b/i,
  ];

  score += Math.min(15, signals.filter(pattern => pattern.test(input.details)).length * 5);
  score = Math.min(100, score);

  return {
    score,
    qualificationLevel: score >= 80 ? "high_intent" : score >= 60 ? "strong" : score >= 40 ? "potential" : "unqualified",
    priority: score >= 80 ? "urgent" : score >= 60 ? "high" : score >= 40 ? "normal" : "low",
    buyingIntent: score >= 80 ? "high" : score >= 60 ? "strong" : score >= 40 ? "potential" : "low",
  };
}
function opportunityType(service: string): string | null {
  const value = service.toLowerCase();

  if (value.includes("solar")) return "solar_installation";
  if (value.includes("electrical")) return "electrical_installation";
  if (value.includes("backup")) return "backup_power";
  if (value.includes("storage")) return "energy_storage";
  if (value.includes("maintenance")) return "maintenance";
  if (value.includes("bulk")) return "rfq";
  if (value.includes("automation") || value.includes("energyos")) return "consultancy";
  if (value.includes("manufacturer partnership")) return null;
  return "other";
}

async function finishJob(
  jobId: string,
  claimToken: string,
  result: "completed" | "failed",
  error: string | null,
) {
  const { data, error: finishError } = await supabaseAdmin.rpc(
    "finish_growth_job",
    {
      p_job_id: jobId,
      p_claim_token: claimToken,
      p_result: result,
      p_error: error,
    },
  );

  if (finishError || data !== true) {
    throw new Error(
      "Unable to finish inbound job: " +
        (finishError?.message ?? "claim token rejected"),
    );
  }
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.SAMIZ_GROWTH_WORKER_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  const providedSecret = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (
    !expectedSecret ||
    expectedSecret.length < 32 ||
    !providedSecret ||
    !safeSecretMatch(providedSecret, expectedSecret)
  ) {
    return respond({ error: "Worker authentication failed." }, 401);
  }

  let job: {
    job_id: string;
    job_type: string;
    payload: Record<string, unknown>;
    claim_token: string;
  } | null = null;

  let mappingId: string | null = null;

  try {
    const { data: claimed, error: claimError } = await supabaseAdmin.rpc(
      "claim_growth_job",
      { p_job_type: "inbound_sync", p_scope: "Nigeria" },
    );

    if (claimError) {
      throw new Error("Queue claim failed: " + claimError.message);
    }

    job = Array.isArray(claimed) ? claimed[0] ?? null : null;

    if (!job) {
      return respond({
        message: "No queued inbound sync jobs.",
        processed: false,
      });
    }

    const sourceType = clean(job.payload?.source_type);
    const sourceRecordId = clean(job.payload?.source_record_id);

    if (
      !["contact_enquiry", "marketplace_quote_request"].includes(sourceType) ||
      !/^[0-9a-f-]{36}$/i.test(sourceRecordId)
    ) {
      throw new Error("Invalid inbound job payload.");
    }

    const { data: mapping, error: mappingError } = await supabaseAdmin
      .from("growth_inbound_sources")
      .select("*")
      .eq("source_type", sourceType)
      .eq("source_record_id", sourceRecordId)
      .maybeSingle();

    if (mappingError || !mapping) {
      throw new Error(
        "Inbound source mapping not found: " +
          (mappingError?.message ?? "missing mapping"),
      );
    }

    mappingId = mapping.id;

    if (mapping.processing_status === "completed") {
      await finishJob(job.job_id, job.claim_token, "completed", null);
      return respond({
        message: "Inbound record was already processed.",
        processed: true,
        duplicate: true,
      });
    }

    await supabaseAdmin
      .from("growth_inbound_sources")
      .update({
        processing_status: "processing",
        attempts: (mapping.attempts ?? 0) + 1,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", mapping.id);

    let source: Record<string, any> | null = null;
    let product: Record<string, any> | null = null;

    if (sourceType === "contact_enquiry") {
      const result = await supabaseAdmin
        .from("contact_enquiries")
        .select("id,full_name,company,phone,email,service,message,created_at")
        .eq("id", sourceRecordId)
        .maybeSingle();

      if (result.error || !result.data) {
        throw new Error("Unable to load contact enquiry: " + (result.error?.message ?? "record missing"));
      }

      source = result.data;
    } else {
      const result = await supabaseAdmin
        .from("marketplace_quote_requests")
        .select("id,customer_name,customer_email,customer_phone,organization_name,product_id,quantity,quantity_unit,delivery_location,customer_message,created_at")
        .eq("id", sourceRecordId)
        .maybeSingle();

      if (result.error || !result.data) {
        throw new Error("Unable to load marketplace quote request: " + (result.error?.message ?? "record missing"));
      }

      source = result.data;

      const productResult = await supabaseAdmin
        .from("marketplace_products")
        .select("id,name,category,description,brand,model_number")
        .eq("id", source.product_id)
        .maybeSingle();

      if (productResult.error) {
        throw new Error("Unable to load requested product: " + productResult.error.message);
      }

      product = productResult.data;
    }

    const fullName = clean(
      source.full_name ?? source.customer_name,
    );
    const organization = clean(
      source.company ?? source.organization_name,
    );
    const email = normalizeEmail(clean(
      source.email ?? source.customer_email,
    ));
    const phone = normalizePhone(clean(
      source.phone ?? source.customer_phone,
    ));

    if (!fullName || (!email && !phone)) {
      throw new Error("Inbound record has no usable name and contact details.");
    }

    const displayName = organization || fullName;
    const buyerScore = scoreInboundBuyer({
      sourceType,
      details: clean(source.message ?? source.customer_message),
      organization,
      quantity: source.quantity,
      location: clean(source.delivery_location),
    });
    const identifiers = [
      email ? email : null,
      phone ? phone : null,
    ].filter((value): value is string => Boolean(value));

    let prospectId = mapping.prospect_id as string | null;

    // Reuse an existing prospect only when contact details identify one
    // unambiguous record.
    if (!prospectId) {
      const { data: matches, error: matchError } = await supabaseAdmin
        .from("growth_contacts")
        .select("prospect_id")
        .in("normalized_value", identifiers);

      if (matchError) {
        throw new Error("Prospect matching failed: " + matchError.message);
      }

      const matchedIds = [
        ...new Set((matches ?? []).map((row: any) => row.prospect_id)),
      ];

      if (matchedIds.length > 1) {
        throw new Error(
          "Manual review required: contact details match multiple prospects.",
        );
      }

      if (matchedIds.length === 1) {
        prospectId = matchedIds[0];
      }
    }

    const now = new Date().toISOString();

    if (!prospectId) {
      const dedupeKey = "inbound:" + sourceType + ":" + sourceRecordId;

      const existing = await supabaseAdmin
        .from("growth_prospects")
        .select("id")
        .eq("dedupe_key", dedupeKey)
        .maybeSingle();

      if (existing.error) {
        throw new Error("Prospect lookup failed: " + existing.error.message);
      }

      prospectId = existing.data?.id ?? null;

      if (!prospectId) {
        const { data: prospect, error: prospectError } = await supabaseAdmin
          .from("growth_prospects")
          .insert({
            entity_type: organization ? "business" : "individual",
            display_name: displayName,
            company_name: organization || null,
            industry: sourceType === "marketplace_quote_request"
              ? "Engineering and energy products"
              : "Engineering and energy services",
            segment: sourceType === "marketplace_quote_request"
              ? "Marketplace buyer"
              : "Website enquiry",
            country: "Nigeria",
            lifecycle_status: "discovered",
            qualification_level: buyerScore.qualificationLevel,
            priority: buyerScore.priority,
            buyer_score: buyerScore.score,
            source_type: sourceType,
            dedupe_key: dedupeKey,
            notes: `Imported from an inbound customer request. Buyer score: ${buyerScore.score}/100. Respond only to the specific request received.`,
          })
          .select("id")
          .single();

        if (prospectError || !prospect) {
          throw new Error("Prospect creation failed: " + (prospectError?.message ?? "no record returned"));
        }

        prospectId = prospect.id;
      }
    }

    // Save the prospect link immediately so a retry can resume safely.
    await supabaseAdmin
      .from("growth_inbound_sources")
      .update({
        prospect_id: prospectId,
        updated_at: now,
      })
      .eq("id", mapping.id);

    const contacts = [
      email ? { channel: "email", value: email } : null,
      phone ? { channel: "phone", value: phone } : null,
    ].filter((item): item is { channel: string; value: string } => Boolean(item));

    for (const contact of contacts) {
      const existingContact = await supabaseAdmin
        .from("growth_contacts")
        .select("id")
        .eq("prospect_id", prospectId)
        .eq("channel", contact.channel)
        .eq("normalized_value", contact.value)
        .maybeSingle();

      if (existingContact.error) {
        throw new Error("Contact lookup failed: " + existingContact.error.message);
      }

      if (!existingContact.data) {
        const { error: contactError } = await supabaseAdmin
          .from("growth_contacts")
          .insert({
            prospect_id: prospectId,
            full_name: fullName,
            role: organization ? "Buyer / Enquirer" : "Individual enquirer",
            channel: contact.channel,
            contact_value: contact.value,
            normalized_value: contact.value,
            verification_status: "unverified",
          });

        if (contactError) {
          throw new Error("Contact save failed: " + contactError.message);
        }
      }
    }

    let opportunityId = mapping.opportunity_id as string | null;
    let opportunityTitle = "";

    if (sourceType === "marketplace_quote_request") {
      opportunityTitle = "Marketplace quote request: " +
        clean(product?.name) || "Marketplace product enquiry";
    } else {
      opportunityTitle = clean(source.service) + " enquiry";
    }

    const service = clean(source.service);
    const type = sourceType === "marketplace_quote_request"
      ? "rfq"
      : opportunityType(service);

    if (!opportunityId && type) {
      const description = sourceType === "marketplace_quote_request"
        ? [
            "Product: " + clean(product?.name),
            "Category: " + clean(product?.category),
            "Brand: " + clean(product?.brand),
            "Model: " + clean(product?.model_number),
            "Quantity: " + clean(source.quantity) + " " + clean(source.quantity_unit),
            "Delivery location: " + clean(source.delivery_location),
            "Buyer message: " + clean(source.customer_message),
            "Buyer qualification score: " + buyerScore.score + "/100",
          ].filter(Boolean).join("\n")
        : clean(source.message);

      const { data: opportunity, error: opportunityError } = await supabaseAdmin
        .from("growth_opportunities")
        .insert({
          prospect_id: prospectId,
          opportunity_type: type,
          title: opportunityTitle,
          description: description || null,
          location: clean(source.delivery_location) || null,
          buying_intent: buyerScore.buyingIntent,
          buyer_score: buyerScore.score,
          currency: "NGN",
          status: "identified",
        })
        .select("id")
        .single();

      if (opportunityError || !opportunity) {
        throw new Error("Opportunity creation failed: " + (opportunityError?.message ?? "no record returned"));
      }

      opportunityId = opportunity.id;
    }

    const evidenceTitle = sourceType === "marketplace_quote_request"
      ? "Marketplace buyer quote request"
      : "Website contact enquiry";

    const evidenceExcerpt = sourceType === "marketplace_quote_request"
      ? clean(source.customer_message)
      : clean(source.message);

    const { error: evidenceError } = await supabaseAdmin
      .from("growth_evidence")
      .insert({
        prospect_id: prospectId,
        opportunity_id: opportunityId,
        source_type: sourceType,
        title: evidenceTitle,
        excerpt: evidenceExcerpt || null,
        relevance_summary: sourceType === "marketplace_quote_request"
          ? "Buyer submitted a quote request for a listed marketplace product."
          : "Person or organisation submitted a direct service enquiry through the Samiz website.",
        confidence: 0.98,
        captured_at: source.created_at ?? now,
      });

    if (evidenceError) {
      throw new Error("Evidence save failed: " + evidenceError.message);
    }

    const { error: activityError } = await supabaseAdmin
      .from("growth_activities")
      .insert({
        prospect_id: prospectId,
        opportunity_id: opportunityId,
        activity_type: sourceType === "marketplace_quote_request"
          ? "marketplace_quote_request_received"
          : "website_enquiry_received",
        direction: "inbound",
        channel: email ? "email" : "phone",
        summary: evidenceTitle + ": " + displayName,
        outcome: "Received. Follow-up is limited to responding to this specific request.",
        performed_by: "system",
      });

    if (activityError) {
      throw new Error("Activity save failed: " + activityError.message);
    }

    const { error: mappingUpdateError } = await supabaseAdmin
      .from("growth_inbound_sources")
      .update({
        prospect_id: prospectId,
        opportunity_id: opportunityId,
        processing_status: "completed",
        imported_at: now,
        last_error: null,
        updated_at: now,
      })
      .eq("id", mapping.id);

    if (mappingUpdateError) {
      throw new Error("Inbound mapping update failed: " + mappingUpdateError.message);
    }

    await finishJob(job.job_id, job.claim_token, "completed", null);

    return respond({
      message: "Inbound request synchronised successfully.",
      processed: true,
      source_type: sourceType,
      prospect_id: prospectId,
      opportunity_id: opportunityId,
    });
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Unknown inbound worker error";

    if (mappingId) {
      await supabaseAdmin
        .from("growth_inbound_sources")
        .update({
          processing_status: "failed",
          last_error: message.slice(0, 2000),
          updated_at: new Date().toISOString(),
        })
        .eq("id", mappingId);
    }

    if (job) {
      const { error: finishError } = await supabaseAdmin.rpc(
        "finish_growth_job",
        {
          p_job_id: job.job_id,
          p_claim_token: job.claim_token,
          p_result: "failed",
          p_error: message.slice(0, 2000),
        },
      );

      if (finishError) {
        console.error("Unable to mark inbound job failed:", finishError.message);
      }
    }

    console.error("Growth inbound worker failed:", message);
    return respond({ error: message, processed: false }, 500);
  }
}