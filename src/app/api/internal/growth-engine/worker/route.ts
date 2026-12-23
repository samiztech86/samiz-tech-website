import crypto from "node:crypto";
import { gunzipSync } from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { classifyGrowthDemand } from "@/lib/growth-engine/sector-intelligence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SOURCE_HOST = "lagosppa.gov.ng";
const NIPEX_URL = "https://nipexmain.nipex-ng.com/home/current-opportunities.php";
const NIPEX_HOST = "nipexmain.nipex-ng.com";
const OGUN_API_URL = "https://api.eprocurements.ogunstate.gov.ng/api/adverts";
const OGUN_API_HOST = "api.eprocurements.ogunstate.gov.ng";
const OGUN_PORTAL_URL = "https://eprocurements.ogunstate.gov.ng/";
const SOURCE_URL = "https://lagosppa.gov.ng/wp-json/wp/v2/posts";
const BENUE_URL = "https://procurement.benuestate.gov.ng/all-tenders/";
const BENUE_HOST = "procurement.benuestate.gov.ng";
const ANAMBRA_URL = "https://eprocure.bpp.an.gov.ng/tenders.php";
const ANAMBRA_HOST = "eprocure.bpp.an.gov.ng";
const OCP_DATASET_URL = "https://data.open-contracting.org/en/publication/64/download?name=2026.jsonl.gz";
const OCP_DATASET_PAGE = "https://data.open-contracting.org/en/publication/64";
const OCP_SOURCE_NAME = "NOCOPO / OCDS 2026 Historical Intelligence";
const MAX_OCP_COMPRESSED_BYTES = 5_000_000;
const MAX_OCP_UNCOMPRESSED_BYTES = 40_000_000;
const MAX_OCP_RECORDS = 2_000;
const MAX_OCP_CANDIDATES = 10;
const MAX_ANAMBRA_DETAIL_REQUESTS = 20;
const MAX_PAGES = 3;
const MAX_CANDIDATES = 40;
const MAX_RESPONSE_BYTES = 2_000_000;

const responseHeaders = {
  "Cache-Control": "no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

type WpPost = {
  id: number;
  date: string;
  link: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  content?: { rendered?: string };
};

type Candidate = {
  source_name: string;
  source_id: string;
  title: string;
  url: string;
  published_at: string;
  relevance_score: number;
  matched_terms: string[];
  closing_date: string | null;
  closing_status: "open" | "expired" | "manual_review";
  review_status: "pending_human_review";
  excerpt: string;
  operator?: string;
  reference?: string;
  document_url?: string;
  eligibility_note?: string;
};

type AnambraTender = {
  reference: string;
  title: string;
  entity: string;
  status: string;
  listing_deadline: string;
  published_at: string;
  detail_url: string;
  description: string;
  category: string;
  funding: string;
  submission_method: string;
  tender_security: string;
  detail_deadline: string;
  detail_error: string | null;
};

function parseAnambraLocalDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    return null;
  }

  const parsed = new Date(trimmed + "+01:00");
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractAnambraField(html: string, field: string): string {
  const rows = html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);

  for (const row of rows) {
    const block = row[1];
    const labels = block.matchAll(/<strong\b[^>]*>([\s\S]*?)<\/strong>/gi);

    for (const label of labels) {
      if (decodeText(label[1]).toLowerCase() !== field.toLowerCase()) {
        continue;
      }

      const afterLabel = block.slice(label.index + label[0].length);
      const value = afterLabel.match(
        /^\s*<\/td>\s*<td\b[^>]*>([\s\S]*?)<\/td>/i,
      );

      if (value) return decodeText(value[1]);

      const colspanValue = afterLabel.match(
        /^\s*<\/td>\s*<td\b[^>]*colspan=["']?\d+["']?[^>]*>([\s\S]*?)<\/td>/i,
      );

      if (colspanValue) return decodeText(colspanValue[1]);
    }
  }

  return "";
}

async function fetchAnambraDetail(tender: AnambraTender): Promise<AnambraTender> {
  const response = await fetch(tender.detail_url, {
    method: "GET",
    headers: { Accept: "text/html" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error("Anambra tender detail returned HTTP " + response.status);
  }

  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== "https:" || finalUrl.hostname !== ANAMBRA_HOST) {
    throw new Error("Anambra detail redirected outside its approved host.");
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new Error("Anambra detail response exceeded the size limit.");
  }

  const html = await readLimitedResponse(response, MAX_RESPONSE_BYTES);
  const detailReference = extractAnambraField(html, "Tender No");

  if (detailReference !== tender.reference) {
    throw new Error("Anambra detail tender reference did not match the listing.");
  }

  return {
    ...tender,
    title: extractAnambraField(html, "Tender Title") || tender.title,
    entity: extractAnambraField(html, "Advertising/Procuring Entity") || tender.entity,
    description: extractAnambraField(html, "Brief Description"),
    category: extractAnambraField(html, "Procurement Category"),
    funding: extractAnambraField(html, "Funding"),
    submission_method: extractAnambraField(html, "Submission Method Details"),
    tender_security: extractAnambraField(html, "Tender Security"),
    detail_deadline: extractAnambraField(html, "Bid Submission Deadline Date & Time"),
    published_at:
      extractAnambraField(html, "Date & Time of Advert Publication") ||
      tender.published_at,
  };
}

async function fetchAnambraTenders(): Promise<AnambraTender[]> {
  const response = await fetch(ANAMBRA_URL, {
    method: "GET",
    headers: { Accept: "text/html" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw new Error("Anambra eProcurement returned HTTP " + response.status);
  }

  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== "https:" || finalUrl.hostname !== ANAMBRA_HOST) {
    throw new Error("Anambra listing redirected outside its approved host.");
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new Error("Anambra listing response exceeded the size limit.");
  }

  const html = await readLimitedResponse(response, MAX_RESPONSE_BYTES);
  const records: AnambraTender[] = [];
  const rows = html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi);

  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map((cell) => cell[1]);

    if (cells.length < 7) continue;

    const anchor = cells[0].match(
      /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!anchor) continue;

    const title = decodeText(anchor[2]);
    const reference = decodeText(cells[1]);
    const entity = decodeText(cells[2]);
    const status = decodeText(cells[3]);
    const listingDeadline = decodeText(cells[5]);
    const publishedAt = decodeText(cells[6]);

    if (!title || !reference || !entity) continue;

    let detailUrl: URL;
    try {
      detailUrl = new URL(anchor[1], ANAMBRA_URL);
    } catch {
      continue;
    }

    if (
      detailUrl.protocol !== "https:" ||
      detailUrl.hostname !== ANAMBRA_HOST ||
      detailUrl.pathname !== "/tender_info.php" ||
      detailUrl.searchParams.get("tender_ref") !== reference
    ) {
      continue;
    }

    records.push({
      reference,
      title,
      entity,
      status,
      listing_deadline: listingDeadline,
      published_at: publishedAt,
      detail_url: detailUrl.toString(),
      description: "",
      category: "",
      funding: "",
      submission_method: "",
      tender_security: "",
      detail_deadline: "",
      detail_error: null,
    });
  }

  const eligible = records
    .filter((tender) => {
      if (tender.status.toLowerCase() !== "published") return false;

      const deadline = parseAnambraLocalDate(tender.listing_deadline);
      if (!deadline || deadline.getTime() <= Date.now()) return false;

      const relevance = scoreNotice(tender.title, tender.entity);
      const strongMatches = relevance.matches.filter(
        (term) => !["electrical", "energy", "procurement_notice"].includes(term),
      );

      return relevance.score >= 4 && strongMatches.length > 0;
    })
    .sort((a, b) => {
      const first = parseAnambraLocalDate(a.listing_deadline)?.getTime() ?? Infinity;
      const second = parseAnambraLocalDate(b.listing_deadline)?.getTime() ?? Infinity;
      return first - second;
    })
    .slice(0, MAX_ANAMBRA_DETAIL_REQUESTS);

  const details = await Promise.allSettled(
    eligible.map((tender) => fetchAnambraDetail(tender)),
  );

  const detailByReference = new Map<string, AnambraTender>();
  details.forEach((result, index) => {
    const original = eligible[index];
    if (result.status === "fulfilled") {
      detailByReference.set(original.reference, result.value);
    } else {
      detailByReference.set(original.reference, {
        ...original,
        detail_error: String(result.reason).slice(0, 400),
      });
    }
  });

  return records.map((record) => detailByReference.get(record.reference) ?? record);
}

function buildAnambraCandidates(
  tenders: AnambraTender[],
  diagnostics: {
    invalid_records: number;
    inactive: number;
    invalid_dates: number;
    expired: number;
    irrelevant: number;
    detail_fetch_errors: number;
    accepted: number;
  },
): Candidate[] {
  const candidates: Candidate[] = [];

  for (const tender of tenders) {
    if (!tender.reference || !tender.title || !tender.entity) {
      diagnostics.invalid_records++;
      continue;
    }

    if (tender.status.toLowerCase() !== "published") {
      diagnostics.inactive++;
      continue;
    }

    const deadlineText = tender.detail_deadline || tender.listing_deadline;
    const deadline = parseAnambraLocalDate(deadlineText);

    if (!deadline) {
      diagnostics.invalid_dates++;
      continue;
    }

    if (deadline.getTime() <= Date.now()) {
      diagnostics.expired++;
      continue;
    }

    if (tender.detail_error) {
      diagnostics.detail_fetch_errors++;
      continue;
    }

    const title = decodeText(tender.title);
    const description = decodeText(tender.description);
    const category = decodeText(tender.category);
    const entity = decodeText(tender.entity);

    const relevance = scoreNotice(
      title,
      [description, category, entity, tender.funding].join(" "),
    );

    const strongMatches = relevance.matches.filter(
      (term) => !["electrical", "energy", "procurement_notice"].includes(term),
    );

    if (relevance.score < 4 || strongMatches.length === 0) {
      diagnostics.irrelevant++;
      continue;
    }

    diagnostics.accepted++;

    candidates.push({
      source_name: "Anambra State Bureau of Public Procurement",
      source_id: tender.reference,
      title: title.slice(0, 300),
      url: tender.detail_url,
      published_at: tender.published_at,
      relevance_score: relevance.score,
      matched_terms: relevance.matches,
      closing_date: deadlineText,
      closing_status: "open",
      review_status: "pending_human_review",
      excerpt: [
        "Procurement entity: " + entity,
        description ? "Brief: " + description : "",
        category ? "Category: " + category : "",
        tender.funding ? "Funding: " + tender.funding : "",
        "Bid deadline (Nigeria time): " + deadlineText,
        tender.tender_security ? "Tender security: " + tender.tender_security : "",
        tender.submission_method ? "Submission: " + tender.submission_method : "",
      ].filter(Boolean).join(". ").slice(0, 1800),
    });
  }

  return candidates.slice(0, MAX_CANDIDATES);
}

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: responseHeaders });
}

function safeSecretMatch(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function decodeText(value: string | undefined) {
  return (value ?? "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, "-")
    .replace(/&#8217;|&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractClosingDate(text: string): { date: string | null; status: Candidate["closing_status"] } {
  const match = text.match(
    /\b(?:end\s*date|closing\s*date|submission\s*deadline|deadline|close(?:s|d)?\s+on)\s*[:\-]?\s*((?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*,?\s*)?(?:[A-Za-z]+\s+\d{1,2}(?:st|nd|rd|th)?\s*,?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s*,?\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{4}))/i,
  );

  if (!match) return { date: null, status: "manual_review" };

  const cleaned = match[1]
    .replace(/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*,?\s*/i, "")
    .replace(/(\d)(st|nd|rd|th)\b/gi, "$1")
    .replace(/,/g, " ")
    .trim();

  const parsed = new Date(cleaned);

  if (Number.isNaN(parsed.getTime())) {
    return { date: null, status: "manual_review" };
  }

  const date = parsed.toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);

  return {
    date,
    status: date >= today ? "open" : "expired",
  };
}
function scoreNotice(title: string, text: string) {
  const combined = `${title} ${text}`.toLowerCase();
  const matches: string[] = [];
  let score = 0;

  const terms: Array<[string, number]> = [
    ["solar", 5],
    ["photovoltaic", 5],
    ["battery energy storage", 5],
    ["energy storage", 5],
    ["battery bank", 4],
    ["inverter", 5],
    ["electrical installation", 5],
    ["electrical works", 5],
    ["design engineering", 4],
    ["electrification", 4],
    ["transformer", 4],
    ["distribution transformer", 5],
    ["power supply", 4],
    ["power infrastructure", 4],
    ["generator", 4],
    ["diesel generator", 5],
    ["generator maintenance", 5],
    ["genset", 4],
    ["backup power", 5],
    ["uninterruptible power supply", 4],
    ["ups system", 4],
    ["street lighting", 4],
    ["streetlight", 4],
    ["lighting installation", 4],
    ["distribution board", 4],
    ["distribution panel", 4],
    ["electrical panel", 4],
    ["switchgear", 4],
    ["circuit breaker", 4],
    ["substation", 4],
    ["earthing", 3],
    ["wiring", 3],
    ["cabling", 3],
    ["cable installation", 4],
    ["cable supply", 5],
    ["cable accessories", 5],
    ["power cable", 5],
    ["armoured cable", 5],
    ["armored cable", 5],
    ["lv cable", 5],
    ["low voltage cable", 5],
    ["mv cable", 5],
    ["medium voltage cable", 5],
    ["high voltage cable", 5],
    ["fibre optic cable", 5],
    ["fiber optic cable", 5],
    ["cable laying", 4],
    ["cable termination", 4],
    ["cable jointing", 4],
    ["cable tray", 3],
    ["cable gland", 3],
    ["cable lug", 3],
    ["facility maintenance", 3],
    ["electrical maintenance", 4],
    ["maintenance of electrical", 4],
    ["energy audit", 4],
    ["hybrid power", 5],
    ["renewable energy", 4],
    ["telecom tower power", 5],
    ["base station power", 5],
    ["tower electrification", 5],
    ["telecommunications power", 5],
    ["telecom infrastructure", 4],
    ["bts power", 5],
    ["data centre power", 5],
    ["data center power", 5],
    ["rectifier", 4],
    ["electrical", 2],
    ["energy", 2],
  ];

  for (const [term, weight] of terms) {
    if (combined.includes(term)) {
      score += weight;
      matches.push(term);
    }
  }

  const procurementTerms = [
    "invitation for bids",
    "invitation to bid",
    "request for proposals",
    "request for expression",
    "request for quotation",
    "tender",
    "procurement",
    "prequalification",
    "quotation",
  ];

  if (procurementTerms.some((term) => combined.includes(term))) {
    score += 2;
    matches.push("procurement_notice");
  }

  return { score, matches };
}

function classifyProductCategories(title: string, excerpt: string, matchedTerms: string[]): string[] {
  const text = `${title} ${excerpt} ${matchedTerms.join(" ")}`.toLowerCase();
  const categories: string[] = [];

  if (/solar|photovoltaic|battery energy storage|energy storage|battery bank|lithium battery|hybrid power/.test(text))
    categories.push("solar_and_storage");

  if (/generator|genset|backup power|uninterruptible power supply|ups system|diesel power/.test(text))
    categories.push("generators_and_backup_power");

  if (/cable|cabling|fibre optic|fiber optic|armoured|armored|cable gland|cable lug|cable tray|cable termination|cable jointing/.test(text))
    categories.push("cables_and_accessories");

  const hasTelecomContext = /\btelecom(?:munications)?\b|\bbase station\b|\bbts\b|\btower\b|\bdata cent(?:re|er)\b/.test(text);
  const hasTelecomPowerEvidence = /\bpower\b|\brectifier\b|\binverter\b|\bbattery\b|\benergy storage\b|\bgenerator\b|\bbackup\b|\belectrical\b|\btransformer\b|\bswitchgear\b/.test(text);

  if (hasTelecomContext && hasTelecomPowerEvidence)
    categories.push("telecom_power_infrastructure");

  if (/electrical|transformer|switchgear|circuit breaker|substation|distribution board|distribution panel|electrical panel|earthing|wiring|streetlight|street lighting|power infrastructure/.test(text))
    categories.push("electrical_engineering");

  if (/facility maintenance|electrical maintenance|building maintenance|maintenance services|operations and maintenance/.test(text))
    categories.push("facility_maintenance");

  return categories;
}


type MarketplaceMatch = {
  product_id: string;
  name: string;
  slug: string;
  category: string;
  brand: string | null;
  model_number: string | null;
  indicative_price: number | null;
  currency: string;
  price_type: string;
  is_available: boolean;
  supplier_name: string;
  supplier_contact_phone: string | null;
  match_score: number;
  match_reason: string;
};

async function attachMarketplaceMatches<
  T extends Candidate & { product_categories: string[] }
>(items: T[]): Promise<Array<T & { marketplace_matches: MarketplaceMatch[] }>> {
  const { data: products, error: productError } = await supabaseAdmin
    .from("marketplace_products")
    .select("id, name, slug, category, description, brand, model_number, price_type, indicative_price, currency, is_available, is_listed, supplier_id")
    .eq("product_status", "approved")
    .eq("is_listed", true)
    .limit(100);

  if (productError) {
    throw new Error("Unable to load approved marketplace products: " + productError.message);
  }

  const supplierIds = [...new Set((products ?? []).map((product) => product.supplier_id).filter(Boolean))];

  if (supplierIds.length === 0) {
    return items.map((item) => ({ ...item, marketplace_matches: [] }));
  }

  const { data: suppliers, error: supplierError } = await supabaseAdmin
    .from("marketplace_supplier_profiles")
    .select("id, business_name, contact_phone")
    .in("id", supplierIds)
    .eq("verification_status", "approved");

  if (supplierError) {
    throw new Error("Unable to verify marketplace suppliers: " + supplierError.message);
  }

  const supplierById = new Map(
    (suppliers ?? []).map((supplier) => [supplier.id, supplier]),
  );

  const catalogue = (products ?? [])
    .filter((product) => supplierById.has(product.supplier_id))
    .map((product) => ({
      ...product,
      supplier: supplierById.get(product.supplier_id)!,
      searchText: [
        product.name,
        product.category,
        product.description,
        product.brand,
        product.model_number,
      ].filter(Boolean).join(" ").toLowerCase(),
      categories: classifyProductCategories(
        product.name,
        product.description ?? "",
        [product.category ?? ""],
      ),
    }));

  const productFamilies: Array<{ name: string; requirement: RegExp; product: RegExp }> = [
    { name: "Streetlighting", requirement: /\bstreetlights?\b|\bstreet lighting\b|\bsolar lighting\b/, product: /\bstreetlights?\b|\bstreet lights?\b|\bstreet luminaires?\b|\bsolar street lamp\b/ },
    { name: "Solar and backup power systems", requirement: /\bsolar[\s-]+(?:powered|power|energy)\s+systems?\b|\bsolar\s+systems?\b|\boff[\s-]?grid\s+solar\b|\b(?:alternative|alternate)\s+energy\s+(?:supply|source)\b|\b(?:alternative|alternate)\s+source\s+of\s+energy\b|\bsolar\s+(?:backup|hybrid)\s+power\b/, product: /\benergy storage systems?\b|\bess\b|\bbess\b|\bhybrid solar inverters?\b|\bsolar inverters?\b|\bphotovoltaic modules?\b|\bsolar panels?\b/ },
    { name: "Solar panels", requirement: /\bsolar panels?\b|\bphotovoltaic modules?\b|\bpv modules?\b/, product: /\bsolar panels?\b|\bphotovoltaic modules?\b|\bpv modules?\b/ },
    { name: "Inverters", requirement: /\binverters?\b|\bhybrid inverter\b/, product: /\binverters?\b/ },
    { name: "Batteries and storage", requirement: /\bbatter(?:y|ies)\b|\blithium\b|\bbess\b|\benergy storage\b/, product: /\bbatter(?:y|ies)\b|\blithium\b|\bbess\b|\benergy storage\b|\bess\b/ },
    { name: "Generators", requirement: /\bgenerators?\b|\bgensets?\b/, product: /\bgenerators?\b|\bgensets?\b/ },
    { name: "Cables", requirement: /\bcables?\b|\bwires?\b|\bconductors?\b|\bcable joint(?:s|ing)?\b|\bcable termination\b/, product: /\bcables?\b|\bwires?\b|\bconductors?\b|\bcable joint(?:s|ing)?\b|\bcable termination\b/ },
    { name: "Switchgear and protection", requirement: /\bswitchgear\b|\bcircuit breakers?\b|\bfuses?\b|\bsurge protection\b/, product: /\bswitchgear\b|\bcircuit breakers?\b|\bbreakers?\b|\bfuses?\b|\bsurge protection\b/ },
    { name: "Transformers", requirement: /\btransformers?\b/, product: /\btransformers?\b/ },
    { name: "Distribution boards", requirement: /\bdistribution boards?\b|\bpanel boards?\b|\bconsumer units?\b/, product: /\bdistribution boards?\b|\bpanel boards?\b|\bconsumer units?\b/ },
    { name: "Earthing", requirement: /\bearthing\b|\bgrounding\b|\bearth electrodes?\b/, product: /\bearthing\b|\bgrounding\b|\bearth electrodes?\b/ },
    { name: "Floodlighting", requirement: /\bfloodlights?\b|\bflood lighting\b/, product: /\bfloodlights?\b|\bflood lighting\b/ },
  ];

  return items.map((item) => {
    const candidateText = `${item.title} ${item.excerpt} ${item.matched_terms.join(" ")}`.toLowerCase();

    const matches = catalogue.map((product) => {
      const matchedFamilies = productFamilies.filter(
        (family) => family.requirement.test(candidateText) && family.product.test(product.searchText),
      );

      const score = matchedFamilies.length > 0 ? 85 : 0;
      const reason = matchedFamilies.length > 0
        ? "Direct product-type match: " + matchedFamilies.map((family) => family.name).join(", ")
        : "";

      return { product, score, reason };
    })
      .filter((match) => match.score >= 45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    return {
      ...item,
      marketplace_matches: matches.map(({ product, score, reason }) => ({
        product_id: product.id,
        name: product.name,
        slug: product.slug,
        category: product.category,
        brand: product.brand,
        model_number: product.model_number,
        indicative_price: product.indicative_price,
        currency: product.currency || "NGN",
        price_type: product.price_type,
        is_available: product.is_available,
        supplier_name: product.supplier.business_name,
        supplier_contact_phone: product.supplier.contact_phone,
        match_score: score,
        match_reason: reason,
      })),
    };
  });
}
async function fetchOcpIntelligence(): Promise<{
  candidates: Candidate[];
  recordsProcessed: number;
}> {
  const response = await fetch(OCP_DATASET_URL, {
    cache: "no-store",
    headers: { Accept: "application/gzip, application/octet-stream" },
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw new Error(`OCP dataset returned HTTP ${response.status}.`);
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_OCP_COMPRESSED_BYTES) {
    throw new Error("OCP compressed dataset exceeds size limit.");
  }

  if (!response.body) throw new Error("OCP dataset response has no body.");

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > MAX_OCP_COMPRESSED_BYTES) {
        throw new Error("OCP compressed dataset exceeded size limit.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) throw new Error("OCP dataset download was empty.");

  const decompressed = gunzipSync(Buffer.concat(chunks), {
    maxOutputLength: MAX_OCP_UNCOMPRESSED_BYTES,
  });

  const jsonl = new TextDecoder("utf-8", { fatal: true }).decode(decompressed);
  const lines = jsonl.split(/\r?\n/).filter((line) => line.trim());
  const candidates: Candidate[] = [];
  const seen = new Set<string>();

  const patterns = [
    /\bsolar\b|\bphotovoltaic\b|\bpv system\b/i,
    /\bbattery storage\b|\bbess\b|\blithium battery\b|\bbattery bank\b/i,
    /\bgenerator\b(?!\s+house\b)|\bgenset\b|\bbackup power\b|\bhybrid power\b/i,
    /\bpower cable\b|\barmou?red cable\b|\blv cable\b|\bmv cable\b|\bhv cable\b/i,
    /\bcable gland\b|\bcable lug\b|\bcable tray\b|\bcable termination\b|\bcable joint/i,
    /\bfibre optic\b|\bfiber optic\b|\btelecommunication cable\b|\bnetwork cable\b/i,
    /\bswitchgear\b|\btransformer\b|\bcircuit breaker\b|\bdistribution board\b|\bsubstation\b/i,
    /\belectrical installation\b|\belectrical works\b|\belectrical wiring\b|\bpower distribution\b/i,
    /\btelecom(?:munications)? power\b|\bbase station power\b|\btower electrification\b|\brectifier system\b|\bdata cent(?:re|er) power\b/i,
    /\bstreet ?light(?:ing)?\b|\bsolar lighting\b|\bfacility maintenance\b|\belectrical maintenance\b/i,
  ];

  type OcpJson = string | number | boolean | null | OcpJson[] | { [key: string]: OcpJson };
  type OcpObject = { [key: string]: OcpJson };

  const asObject = (value: OcpJson | undefined): OcpObject =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? value
      : {};

  const asString = (value: OcpJson | undefined): string | undefined =>
    typeof value === "string" ? value : undefined;

  const records = lines.slice(0, MAX_OCP_RECORDS);

  for (const line of records) {
    let record: OcpObject;

    try {
      const parsed: unknown = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      record = parsed as OcpObject;
    } catch {
      continue;
    }

    const planning = asObject(record.planning);
    const tender = asObject(record.tender);
    const buyer = asObject(record.buyer);
    const projects = Array.isArray(planning.projects) ? planning.projects : [];
    const items = Array.isArray(tender.items) ? tender.items : [];

    const isNonDemandProgramme = (value: string) =>
      /\b(training|empowerment|youth programme|youths|sensitisation|capacity building)\b/i.test(value);

    const projectTitles = projects
      .map((item) => asString(asObject(item).title))
      .filter((value): value is string => Boolean(value))
      .filter((value) => !isNonDemandProgramme(value));

    const itemDescriptions = items
      .map((item) => asString(asObject(item).description))
      .filter((value): value is string => Boolean(value))
      .filter((value) => !isNonDemandProgramme(value));

    const qualificationText = [
      asString(tender.title),
      ...projectTitles,
      ...itemDescriptions,
    ]
      .filter((value): value is string => Boolean(value))
      .join(" ")
      .slice(0, 20_000);

    const matchedTerms = patterns
      .map((pattern, index) =>
        pattern.test(qualificationText) ? `product_signal_${index + 1}` : null
      )
      .filter((value): value is string => value !== null);

    if (matchedTerms.length === 0) continue;

    const sourceId =
      typeof record.id === "string" ? record.id :
      typeof record.ocid === "string" ? record.ocid : "";

    if (!sourceId || seen.has(sourceId)) continue;
    seen.add(sourceId);

    if (candidates.length >= MAX_OCP_CANDIDATES) continue;

    const title =
      (typeof tender.title === "string" && tender.title) ||
      asString(asObject(projects[0]).title) ||
      `Historical procurement record - ${asString(buyer.name) || sourceId}`;

    candidates.push({
      source_name: OCP_SOURCE_NAME,
      source_id: sourceId,
      title: title.slice(0, 300),
      url: OCP_DATASET_PAGE,
      published_at: typeof record.date === "string" ? record.date : "",
      relevance_score: Math.min(12, matchedTerms.length * 4),
      matched_terms: matchedTerms,
      closing_date: null,
      closing_status: "manual_review",
      review_status: "pending_human_review",
      excerpt: [
        buyer.name ? `Buyer: ${buyer.name}.` : "",
        typeof tender.description === "string" ? tender.description : "",
        typeof planning.rationale === "string" ? planning.rationale : "",
      ].filter(Boolean).join(" ").slice(0, 1500),
      operator: typeof buyer.name === "string" ? buyer.name : undefined,
      reference: typeof record.ocid === "string" ? record.ocid : sourceId,
      eligibility_note:
        "Historical NOCOPO/OCDS record, not a live tender feed. Independently verify the original notice, current status, deadline, buyer and eligibility.",
    });
  }

  return {
    candidates,
    recordsProcessed: records.length,
  };
}

async function readLimitedResponse(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) throw new Error("The procurement source returned an empty response.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("The procurement source response exceeded the size limit.");
      }

      result += decoder.decode(value, { stream: true });
    }

    result += decoder.decode();
    return result;
  } finally {
    reader.releaseLock();
  }
}
async function fetchRecentNotices(): Promise<WpPost[]> {
  const posts: WpPost[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(SOURCE_URL);
    url.searchParams.set("per_page", "50");
    url.searchParams.set("page", String(page));
    url.searchParams.set("orderby", "date");
    url.searchParams.set("order", "desc");
    url.searchParams.set(
      "_fields",
      "id,date,link,title,excerpt,content",
    );

    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      throw new Error(`Lagos PPA returned HTTP ${response.status}.`);
    }

    const finalUrl = new URL(response.url);
    if (finalUrl.hostname !== SOURCE_HOST || finalUrl.protocol !== "https:") {
      throw new Error("The procurement source redirected outside its approved host.");
    }

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_RESPONSE_BYTES) {
      throw new Error("The procurement source response exceeded the size limit.");
    }

    const raw = await readLimitedResponse(response, MAX_RESPONSE_BYTES);

    const batch: unknown = JSON.parse(raw);
    if (!Array.isArray(batch)) {
      throw new Error("The procurement source returned an unexpected response.");
    }

    posts.push(...(batch as WpPost[]));

    if (batch.length < 50) break;
  }

  return posts;
}


type OgunAdvert = {
  id: number;
  title: string;
  status: string;
  created_at: string;
};

type OgunAdvertResponse = {
  status?: boolean;
  message?: string;
  data?: {
    data?: OgunAdvert[];
    current_page?: number;
    last_page?: number;
    per_page?: number;
    total?: number;
  };
};

async function fetchOgunAdverts(): Promise<OgunAdvert[]> {
  const adverts: OgunAdvert[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(OGUN_API_URL);
    url.searchParams.set("page", String(page));

    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      throw new Error(`Ogun eProcurement returned HTTP ${response.status}.`);
    }

    const finalUrl = new URL(response.url);
    if (finalUrl.hostname !== OGUN_API_HOST || finalUrl.protocol !== "https:") {
      throw new Error("Ogun eProcurement redirected outside its approved host.");
    }

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_RESPONSE_BYTES) {
      throw new Error("Ogun eProcurement response exceeded the size limit.");
    }

    const raw = await readLimitedResponse(response, MAX_RESPONSE_BYTES);
    const result: unknown = JSON.parse(raw);

    if (
      typeof result !== "object" ||
      result === null ||
      !("data" in result)
    ) {
      throw new Error("Ogun eProcurement returned an unexpected response.");
    }

    const envelope = result as OgunAdvertResponse;
    const pagination = envelope.data;

    if (
      typeof pagination !== "object" ||
      pagination === null ||
      !Array.isArray(pagination.data)
    ) {
      throw new Error("Ogun eProcurement returned an unexpected adverts collection.");
    }

    adverts.push(...pagination.data);

    const lastPage = Number(pagination.last_page ?? page);
    if (!Number.isInteger(lastPage) || lastPage < 1) {
      throw new Error("Ogun eProcurement returned invalid pagination metadata.");
    }

    if (page >= lastPage || page >= MAX_PAGES) break;
  }

  return adverts;
}

type BenueTender = {
  id: number;
  title: string;
  category?: string;
  status: string;
  published_date?: string;
  closing_date?: string;
  description?: string;
  slug?: string;
};

type NipexOpportunity = {
  id: string;
  title: string;
  operator: string;
  reference: string;
  closing_date: string | null;
  status: string;
  document_url: string | null;
};

function extractNipexField(block: string, field: string): string {
  const entries = [
    ...block.matchAll(
      /<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi,
    ),
  ];

  const entry = entries.find(
    (match) => decodeText(match[1]).toLowerCase() === field.toLowerCase(),
  );

  return entry ? decodeText(entry[2]) : "";
}

async function fetchBenueTenders(): Promise<BenueTender[]> {
  const response = await fetch(BENUE_URL, {
    method: "GET",
    headers: { Accept: "text/html" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Benue procurement returned HTTP ${response.status}.`);
  }

  const finalUrl = new URL(response.url);
  if (finalUrl.hostname !== BENUE_HOST || finalUrl.protocol !== "https:") {
    throw new Error("Benue procurement redirected outside its approved host.");
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new Error("Benue procurement response exceeded the size limit.");
  }

  const html = await readLimitedResponse(response, MAX_RESPONSE_BYTES);
  const match = html.match(
    /window\.__PAGE_DATA__\s*=\s*JSON\.parse\('((?:\\.|[^'])*)'\)/,
  );

  if (!match) {
    throw new Error("Benue procurement page did not contain its expected tender data.");
  }

  const escaped = match[1]
    .replace(/\\'/g, "'")
    .replace(/"/g, '\\"');

  const jsonText = JSON.parse('"' + escaped + '"') as string;
  const pageData: unknown = JSON.parse(jsonText);

  if (
    typeof pageData !== "object" ||
    pageData === null ||
    !("tenders" in pageData) ||
    !Array.isArray(pageData.tenders)
  ) {
    throw new Error("Benue procurement returned an unexpected tender collection.");
  }

  return pageData.tenders.slice(0, 200) as BenueTender[];
}

async function fetchNipexOpportunities(): Promise<NipexOpportunity[]> {
  const response = await fetch(NIPEX_URL, {
    method: "GET",
    headers: { Accept: "text/html" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`NipeX returned HTTP ${response.status}.`);
  }

  const finalUrl = new URL(response.url);
  if (finalUrl.hostname !== NIPEX_HOST || finalUrl.protocol !== "https:") {
    throw new Error("NipeX redirected outside its approved HTTPS host.");
  }

  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new Error("NipeX response exceeded the size limit.");
  }

  const html = await readLimitedResponse(response, MAX_RESPONSE_BYTES);
  const records = html.matchAll(
    /<details\b[^>]*id=["\x27](opp-\d+)["\x27][^>]*>([\s\S]*?)<\/details>/gi,
  );

  const opportunities: NipexOpportunity[] = [];

  for (const record of records) {
    const id = record[1];
    const block = record[2];
    const summaryMatch = block.match(
      /<summary\b[^>]*>([\s\S]*?)<\/summary>/i,
    );

    if (!summaryMatch) continue;

    const spans = [
      ...summaryMatch[1].matchAll(
        /<span\b[^>]*>([\s\S]*?)<\/span>/gi,
      ),
    ];

    const rawTitle =
      spans.length >= 2
        ? spans[1][1]
        : summaryMatch[1].replace(
            /<span class=["\x27]pill[^>]*>[\s\S]*?<\/span>/gi,
            " ",
          );

    const title = decodeText(rawTitle);
    if (!title) continue;

    const closingDate = extractNipexField(block, "Closing date");
    const status = extractNipexField(block, "Status");
    const operator = extractNipexField(block, "Operator");
    const reference = extractNipexField(block, "Reference");

    const pdfMatch = block.match(
      /href=["\x27]([^"\x27]+\.pdf(?:\?[^"\x27]*)?)["\x27]/i,
    );

    let documentUrl: string | null = null;

    if (pdfMatch) {
      try {
        const parsed = new URL(decodeText(pdfMatch[1]), NIPEX_URL);
        if (parsed.protocol === "https:" && parsed.hostname === NIPEX_HOST) {
          documentUrl = parsed.toString();
        }
      } catch {
        documentUrl = null;
      }
    }

    let normalizedClosingDate: string | null = null;

    if (closingDate) {
      const parsedDate = new Date(`${closingDate} UTC`);
      if (!Number.isNaN(parsedDate.getTime())) {
        normalizedClosingDate = parsedDate.toISOString().slice(0, 10);
      }
    }

    opportunities.push({
      id,
      title,
      operator,
      reference,
      closing_date: normalizedClosingDate,
      status,
      document_url: documentUrl,
    });
  }

  return opportunities;
}
function buildNipexCandidates(
  opportunities: NipexOpportunity[],
  diagnostics: {
    non_open: number;
    expired: number;
    irrelevant: number;
    accepted: number;
  },
): Candidate[] {
  const candidates: Candidate[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const opportunity of opportunities) {
    if (opportunity.status.toLowerCase() !== "open") {
      diagnostics.non_open++;
      continue;
    }

    const closingStatus: Candidate["closing_status"] =
      !opportunity.closing_date
        ? "manual_review"
        : opportunity.closing_date >= today
          ? "open"
          : "expired";

    if (closingStatus === "expired") {
      diagnostics.expired++;
      continue;
    }

    const relevance = scoreNotice(opportunity.title, opportunity.title);
    const strongMatches = relevance.matches.filter(
      (term) => !["electrical", "energy", "procurement_notice"].includes(term),
    );

    if (relevance.score < 4 || strongMatches.length === 0) {
      diagnostics.irrelevant++;
      continue;
    }

    diagnostics.accepted++;

    candidates.push({
      source_name: "NipeX",
      source_id: opportunity.id,
      title: opportunity.title.slice(0, 300),
      url: `${NIPEX_URL}#${opportunity.id}`,
      published_at: "",
      relevance_score: relevance.score,
      matched_terms: relevance.matches,
      closing_date: opportunity.closing_date,
      closing_status: closingStatus,
      review_status: "pending_human_review",
      excerpt: [
        `Operator: ${opportunity.operator || "Not stated"}`,
        `Reference: ${opportunity.reference || "Not stated"}`,
        `Status: ${opportunity.status}`,
        `Closing date: ${opportunity.closing_date || "Manual verification required"}`,
      ].join(". ").slice(0, 1800),
      operator: opportunity.operator || undefined,
      reference: opportunity.reference || undefined,
      document_url: opportunity.document_url || undefined,
      eligibility_note:
        "NipeX states that bidding requires prequalification under the matching product and service codes. Verify Samiz eligibility before pursuing.",
    });
  }

  return candidates.slice(0, MAX_CANDIDATES);
}
function buildOgunCandidates(
  adverts: OgunAdvert[],
  diagnostics: {
    invalid_records: number;
    inactive: number;
    irrelevant: number;
    accepted: number;
  },
): Candidate[] {
  const candidates: Candidate[] = [];

  for (const advert of adverts) {
    if (!Number.isInteger(advert.id) || typeof advert.title !== "string") {
      diagnostics.invalid_records++;
      continue;
    }

    if (advert.status !== "1") {
      diagnostics.inactive++;
      continue;
    }

    const title = decodeText(advert.title);
    const relevance = scoreNotice(title, title);
    const strongMatches = relevance.matches.filter(
      (term) => !["electrical", "energy", "procurement_notice"].includes(term),
    );

    if (relevance.score < 4 || strongMatches.length === 0) {
      diagnostics.irrelevant++;
      continue;
    }

    diagnostics.accepted++;

    candidates.push({
      source_name: "Ogun State eProcurement",
      source_id: String(advert.id),
      title: title.slice(0, 300),
      url: OGUN_PORTAL_URL,
      published_at: advert.created_at,
      relevance_score: relevance.score,
      matched_terms: relevance.matches,
      closing_date: null,
      closing_status: "manual_review",
      review_status: "pending_human_review",
      excerpt: title.slice(0, 1800),
    });
  }

  return candidates.slice(0, MAX_CANDIDATES);
}
function buildBenueCandidates(
  tenders: BenueTender[],
  diagnostics: {
    invalid_records: number;
    inactive: number;
    invalid_dates: number;
    expired: number;
    irrelevant: number;
    accepted: number;
  },
): Candidate[] {
  const candidates: Candidate[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const tender of tenders) {
    if (
      !Number.isInteger(tender.id) ||
      typeof tender.title !== "string" ||
      typeof tender.status !== "string"
    ) {
      diagnostics.invalid_records++;
      continue;
    }

    if (tender.status.toLowerCase() !== "open") {
      diagnostics.inactive++;
      continue;
    }

    let closingStatus: Candidate["closing_status"] = "manual_review";
    const closingDate = tender.closing_date?.trim() ?? "";

    if (closingDate) {
      const parsedClosingDate = new Date(closingDate);

      if (Number.isNaN(parsedClosingDate.getTime())) {
        diagnostics.invalid_dates++;
      } else {
        const normalizedDate = parsedClosingDate.toISOString().slice(0, 10);

        if (normalizedDate < today) {
          diagnostics.expired++;
          continue;
        }

        closingStatus = "open";
      }
    }

    const title = decodeText(tender.title);
    const description = decodeText(tender.description);
    const category = decodeText(tender.category);
    const relevance = scoreNotice(
      title,
      `${description} ${category}`,
    );

    const strongMatches = relevance.matches.filter(
      (term) => !["electrical", "energy", "procurement_notice"].includes(term),
    );

    if (relevance.score < 4 || strongMatches.length === 0) {
      diagnostics.irrelevant++;
      continue;
    }

    diagnostics.accepted++;

    candidates.push({
      source_name: "Benue State Public Procurement Commission",
      source_id: String(tender.id),
      title: title.slice(0, 300),
      url: BENUE_URL,
      published_at: tender.published_date ?? "",
      relevance_score: relevance.score,
      matched_terms: relevance.matches,
      closing_date: closingDate || null,
      closing_status: closingStatus,
      review_status: "pending_human_review",
      excerpt: [
        description,
        category ? `Category: ${category}` : "",
        `Portal status: ${tender.status}`,
        `Closing date: ${closingDate || "Manual verification required"}`,
      ].filter(Boolean).join(". ").slice(0, 1800),
    });
  }

  return candidates.slice(0, MAX_CANDIDATES);
}

function buildCandidates(
  posts: WpPost[],
  diagnostics: {
    invalid_records: number;
    invalid_dates: number;
    outside_age_window: number;
    invalid_urls: number;
    irrelevant: number;
    expired: number;
    accepted: number;
  },
): Candidate[] {
  const candidates: Candidate[] = [];
  const now = Date.now();
  const newestAllowed = now - 120 * 24 * 60 * 60 * 1000;

  for (const post of posts) {
    if (
      !Number.isInteger(post.id) ||
      typeof post.link !== "string" ||
      typeof post.date !== "string"
    ) {
      diagnostics.invalid_records++;
      continue;
    }

    const publishedAt = Date.parse(post.date);
    if (!Number.isFinite(publishedAt)) {
      diagnostics.invalid_dates++;
      continue;
    }

    if (publishedAt > now || publishedAt < newestAllowed) {
      diagnostics.outside_age_window++;
      continue;
    }

    let sourceUrl: URL;
    try {
      sourceUrl = new URL(post.link);
    } catch {
      diagnostics.invalid_urls++;
      continue;
    }

    if (sourceUrl.protocol !== "https:" || sourceUrl.hostname !== SOURCE_HOST) {
      diagnostics.invalid_urls++;
      continue;
    }

    const title = decodeText(post.title?.rendered);
    const excerpt = decodeText(post.excerpt?.rendered);
    const content = decodeText(post.content?.rendered);
    const combinedText = `${title}. ${excerpt}. ${content}`;
    const relevance = scoreNotice(title, combinedText);

    const strongMatches = relevance.matches.filter(
      (term) => !["electrical", "energy", "procurement_notice"].includes(term),
    );
    if (relevance.score < 4 || strongMatches.length === 0) {
      diagnostics.irrelevant++;
      continue;
    }

    const closing = extractClosingDate(combinedText);
    if (closing.status === "expired") {
      diagnostics.expired++;
      continue;
    }

    diagnostics.accepted++;

    candidates.push({
      source_name: "Lagos Public Procurement Agency",
      source_id: String(post.id),
      title: title.slice(0, 300),
      url: sourceUrl.toString(),
      published_at: post.date,
      relevance_score: relevance.score,
      matched_terms: relevance.matches,
      closing_date: closing.date,
      closing_status: closing.status,
      review_status: "pending_human_review",
      excerpt: combinedText.slice(0, 1800),
    });
  }

  return candidates
    .sort((a, b) => {
      const statusOrder = { open: 0, manual_review: 1, expired: 2 };
      return (
        statusOrder[a.closing_status] - statusOrder[b.closing_status] ||
        b.relevance_score - a.relevance_score
      );
    })
    .slice(0, MAX_CANDIDATES);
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

  let claimedJob: {
    job_id: string;
    job_type: string;
    payload: Record<string, unknown>;
    attempt_number: number;
    max_attempts: number;
    claim_token: string;
  } | null = null;

  let runId: string | null = null;

  try {
    const { data: claimed, error: claimError } = await supabaseAdmin.rpc(
      "claim_growth_job",
      { p_job_type: "market_discovery", p_scope: "Nigeria" },
    );

    if (claimError) throw new Error(`Queue claim failed: ${claimError.message}`);

    claimedJob = Array.isArray(claimed) ? claimed[0] ?? null : null;

    if (!claimedJob) {
      return respond({ message: "No eligible Market Discovery job is queued.", processed: false });
    }

    const scope = claimedJob.payload?.scope;
    if (scope !== "Nigeria") {
      throw new Error(
        `The discovery worker only accepts Nigeria-wide jobs. Received scope '${String(scope)}'.`,
      );
    }

    const { data: run, error: runError } = await supabaseAdmin
      .from("growth_agent_runs")
      .insert({
        agent_type: "market_discovery",
        status: "running",
        started_at: new Date().toISOString(),
        summary: "Scanning five live procurement feeds and a separate historical procurement-intelligence dataset.",
        metadata: {
          job_id: claimedJob.job_id,
          scope: "Nigeria",
          sources: [SOURCE_URL, OGUN_API_URL, NIPEX_URL, BENUE_URL, ANAMBRA_URL, OCP_DATASET_URL],
          automatic_prospect_creation: false,
          outbound_messaging_enabled: false,
        },
      })
      .select("id")
      .single();

    if (runError || !run) {
      throw new Error(`Unable to create discovery run: ${runError?.message ?? "No run returned"}`);
    }

    runId = run.id;

    const sourceScanStartedAt = new Date().toISOString();

    const sourceResults = await Promise.allSettled([
      fetchRecentNotices(),
      fetchOgunAdverts(),
      fetchNipexOpportunities(),
      fetchBenueTenders(),
      fetchAnambraTenders(),
      fetchOcpIntelligence(),
    ]);

    const lagosResult = sourceResults[0];
    const ogunResult = sourceResults[1];
    const nipexResult = sourceResults[2];
    const benueResult = sourceResults[3];
    const anambraResult = sourceResults[4];
    const ocpResult = sourceResults[5];

    const sourceStatus = {
      lagos: lagosResult.status === "fulfilled" ? "completed" : "failed",
      ogun: ogunResult.status === "fulfilled" ? "completed" : "failed",
      nipex: nipexResult.status === "fulfilled" ? "completed" : "failed",
      benue: benueResult.status === "fulfilled" ? "completed" : "failed",
      anambra: anambraResult.status === "fulfilled" ? "completed" : "failed",
      ocp: ocpResult.status === "fulfilled" ? "completed" : "failed",
    };

    const posts = lagosResult.status === "fulfilled" ? lagosResult.value : [];
    const adverts = ogunResult.status === "fulfilled" ? ogunResult.value : [];
    const nipexOpportunities = nipexResult.status === "fulfilled" ? nipexResult.value : [];
    const benueTenders = benueResult.status === "fulfilled" ? benueResult.value : [];
    const anambraTenders = anambraResult.status === "fulfilled" ? anambraResult.value : [];
    const ocpData = ocpResult.status === "fulfilled" ? ocpResult.value : { candidates: [], recordsProcessed: 0 };
    const ocpCandidates = ocpData.candidates;

    const diagnostics = {
      lagos: {
        invalid_records: 0,
        invalid_dates: 0,
        outside_age_window: 0,
        invalid_urls: 0,
        irrelevant: 0,
        expired: 0,
        accepted: 0,
      },
      ogun: { invalid_records: 0, inactive: 0, irrelevant: 0, accepted: 0 },
      nipex: { non_open: 0, expired: 0, irrelevant: 0, accepted: 0 },
      benue: {
        invalid_records: 0,
        inactive: 0,
        invalid_dates: 0,
        expired: 0,
        irrelevant: 0,
        accepted: 0,
      },
      anambra: {
        invalid_records: 0,
        inactive: 0,
        invalid_dates: 0,
        expired: 0,
        irrelevant: 0,
        detail_fetch_errors: 0,
        accepted: 0,
      },
    };

    const classifiedPool = [
      ...buildCandidates(posts, diagnostics.lagos),
      ...buildOgunCandidates(adverts, diagnostics.ogun),
      ...buildNipexCandidates(nipexOpportunities, diagnostics.nipex),
      ...buildBenueCandidates(benueTenders, diagnostics.benue),
      ...buildAnambraCandidates(anambraTenders, diagnostics.anambra),
    ]
      .map((candidate) => ({
        ...candidate,
        product_categories: classifyProductCategories(
          candidate.title,
          candidate.excerpt,
          candidate.matched_terms,
        ),
        sector_intelligence: classifyGrowthDemand(
          candidate.title,
          candidate.excerpt,
          candidate.matched_terms,
        ),
      }))
      .sort((a, b) => b.relevance_score - a.relevance_score);

    const categoryOrder = [
      "solar_and_storage",
      "generators_and_backup_power",
      "cables_and_accessories",
      "electrical_engineering",
      "telecom_power_infrastructure",
      "facility_maintenance",
    ];

    const candidatesByCategory = categoryOrder.map((category) =>
      classifiedPool.filter((candidate) =>
        candidate.product_categories.includes(category),
      ),
    );

    const classifiedCandidates: typeof classifiedPool = [];
    const selectedCandidateKeys = new Set<string>();

    for (
      let rank = 0;
      rank < MAX_CANDIDATES && classifiedCandidates.length < MAX_CANDIDATES;
      rank++
    ) {
      for (const categoryCandidates of candidatesByCategory) {
        const candidate = categoryCandidates[rank];
        if (!candidate || classifiedCandidates.length >= MAX_CANDIDATES) continue;

        const key = `${candidate.source_name}:${candidate.source_id}`;
        if (selectedCandidateKeys.has(key)) continue;

        selectedCandidateKeys.add(key);
        classifiedCandidates.push(candidate);
      }
    }

    for (const candidate of classifiedPool) {
      if (classifiedCandidates.length >= MAX_CANDIDATES) break;

      const key = `${candidate.source_name}:${candidate.source_id}`;
      if (selectedCandidateKeys.has(key)) continue;

      selectedCandidateKeys.add(key);
      classifiedCandidates.push(candidate);
    }

    const ocpClassifiedCandidates = ocpCandidates.map((candidate) => ({
  ...candidate,
  product_categories: classifyProductCategories(candidate.title, candidate.excerpt, candidate.matched_terms),
  sector_intelligence: classifyGrowthDemand(candidate.title, candidate.excerpt, candidate.matched_terms),
}));
    const candidates = await attachMarketplaceMatches([
      ...classifiedCandidates,
      ...ocpClassifiedCandidates,
    ]);
    const recordsProcessed = posts.length + adverts.length + nipexOpportunities.length + benueTenders.length + anambraTenders.length;

    const counts = {
      fetched: recordsProcessed,
      lagos_fetched: posts.length,
      ogun_fetched: adverts.length,
      nipex_fetched: nipexOpportunities.length,
      benue_fetched: benueTenders.length,
      anambra_fetched: anambraTenders.length,
      ocp_records_scanned: ocpData.recordsProcessed,
      live_candidates: classifiedCandidates.length,
      ocp_candidates_staged: ocpClassifiedCandidates.length,
      candidates: candidates.length,
      open: candidates.filter((item) => item.closing_status === "open").length,
      expired: candidates.filter((item) => item.closing_status === "expired").length,
      manual_review: candidates.filter((item) => item.closing_status === "manual_review").length,
      new_candidates_discovered: 0,
      existing_candidates_updated: 0,
      candidates_requiring_manual_review: candidates.filter((item) => item.closing_status === "manual_review").length,
    };

    const sourceErrors = {
      lagos: lagosResult.status === "rejected"
        ? String(lagosResult.reason).slice(0, 500)
        : null,
      ogun: ogunResult.status === "rejected"
        ? String(ogunResult.reason).slice(0, 500)
        : null,
      nipex: nipexResult.status === "rejected"
        ? String(nipexResult.reason).slice(0, 500)
        : null,
      benue: benueResult.status === "rejected"
        ? String(benueResult.reason).slice(0, 500)
        : null,
      anambra: anambraResult.status === "rejected"
  ? String(anambraResult.reason).slice(0, 500)
  : null,
      ocp: ocpResult.status === "rejected"
  ? String(ocpResult.reason).slice(0, 500)
  : null,
    };

    const sourceScanFinishedAt = new Date().toISOString();

    const sourceRunWrites = await Promise.all([
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "lagos_ppa",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.lagos === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: posts.length,
        p_candidates_accepted: classifiedPool.filter(
          (item) => item.source_name === "Lagos Public Procurement Agency",
        ).length,
        p_diagnostics: diagnostics.lagos,
        p_error_message: sourceErrors.lagos,
      }),
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "ogun_eprocurement",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.ogun === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: adverts.length,
        p_candidates_accepted: classifiedPool.filter(
          (item) => item.source_name === "Ogun State eProcurement",
        ).length,
        p_diagnostics: diagnostics.ogun,
        p_error_message: sourceErrors.ogun,
      }),
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "nipex",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.nipex === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: nipexOpportunities.length,
        p_candidates_accepted: classifiedPool.filter(
          (item) => item.source_name === "NipeX",
        ).length,
        p_diagnostics: diagnostics.nipex,
        p_error_message: sourceErrors.nipex,
      }),
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "benue_procurement",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.benue === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: benueTenders.length,
        p_candidates_accepted: classifiedPool.filter(
          (item) => item.source_name === "Benue State Public Procurement Commission",
        ).length,
        p_diagnostics: diagnostics.benue,
        p_error_message: sourceErrors.benue,
      }),
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "anambra_procurement",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.anambra === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: anambraTenders.length,
        p_candidates_accepted: classifiedPool.filter(
          (item) =>
            item.source_name === "Anambra State Bureau of Public Procurement",
        ).length,
        p_diagnostics: diagnostics.anambra,
        p_error_message: sourceErrors.anambra,
      }),
      supabaseAdmin.rpc("record_growth_discovery_source_run", {
        p_source_key: "nocopo_ocds_2026",
        p_agent_run_id: runId,
        p_scan_status: sourceStatus.ocp === "completed" ? "succeeded" : "failed",
        p_started_at: sourceScanStartedAt,
        p_finished_at: sourceScanFinishedAt,
        p_records_fetched: ocpData.recordsProcessed,
        p_candidates_accepted: ocpClassifiedCandidates.length,
        p_diagnostics: {
          records_scanned: ocpData.recordsProcessed,
          candidates_staged: ocpClassifiedCandidates.length,
        },
        p_error_message: sourceErrors.ocp,
      }),
    ]);

    const sourceRunWriteError = sourceRunWrites.find((result) => result.error)?.error;

    if (sourceRunWriteError) {
      throw new Error(
        `Unable to persist discovery source history: ${sourceRunWriteError.message}`,
      );
    }

    if (sourceResults.slice(0, 5).every((result) => result.status === "rejected")) {
      throw new Error(
        "All five live procurement feeds failed. No live discovery results were collected.",
      );
    }

    // Persist discovery candidates before marking the run complete.
    // Conflict updates intentionally omit review_status, review_note,
    // reviewed_by, reviewed_at and conversion links.
    const candidateRows = candidates.map((candidate) => ({
      source_name: candidate.source_name,
      source_id: candidate.source_id,
      run_id: runId,
      title: candidate.title,
      source_url: candidate.url,
      published_at:
        candidate.published_at && Number.isFinite(Date.parse(candidate.published_at))
          ? new Date(candidate.published_at).toISOString()
          : null,
      relevance_score: candidate.relevance_score,
      matched_terms: candidate.matched_terms,
      closing_date: candidate.closing_date,
      closing_status: candidate.closing_status,
      excerpt: candidate.excerpt,
      candidate_data: candidate,
      last_seen_at: new Date().toISOString(),
    }));

    const existingCandidateKeys = new Set<string>();
    const candidateSourceGroups = new Map<string, string[]>();

    for (const candidate of candidateRows) {
      const ids = candidateSourceGroups.get(candidate.source_name) ?? [];
      ids.push(candidate.source_id);
      candidateSourceGroups.set(candidate.source_name, ids);
    }

    for (const [sourceName, sourceIds] of candidateSourceGroups) {
      const { data: existingRows, error: existingLookupError } = await supabaseAdmin
        .from("growth_discovery_candidates")
        .select("source_name, source_id")
        .eq("source_name", sourceName)
        .in("source_id", [...new Set(sourceIds)]);

      if (existingLookupError) {
        throw new Error("Unable to classify existing discovery candidates: " + existingLookupError.message);
      }

      for (const row of existingRows ?? []) {
        existingCandidateKeys.add(row.source_name + "::" + row.source_id);
      }
    }

    counts.new_candidates_discovered = candidateRows.filter(
      (candidate) => !existingCandidateKeys.has(candidate.source_name + "::" + candidate.source_id),
    ).length;
    counts.existing_candidates_updated = candidateRows.length - counts.new_candidates_discovered;
    if (candidateRows.length > 0) {
      const { error: candidateSaveError } = await supabaseAdmin
        .from("growth_discovery_candidates")
        .upsert(candidateRows, {
          onConflict: "source_name,source_id",
        });

      if (candidateSaveError) {
        throw new Error(
          `Unable to persist discovery candidates: ${candidateSaveError.message}`,
        );
      }
    }
    const { error: updateRunError } = await supabaseAdmin
      .from("growth_agent_runs")
      .update({
        status: "completed",
        finished_at: new Date().toISOString(),
        prospects_found: 0,
        opportunities_found: 0,
        records_processed: recordsProcessed,
        summary: `Processed ${recordsProcessed} records across five live feeds. Staged ${classifiedCandidates.length} live candidates and ${ocpClassifiedCandidates.length} historical OCDS candidates for human review. No prospects or opportunities were created.`,
        metadata: {
          job_id: claimedJob.job_id,
          scope: "Nigeria",
          sources: [
            { name: "Lagos Public Procurement Agency", url: SOURCE_URL, status: sourceStatus.lagos },
            { name: "Ogun State eProcurement", url: OGUN_API_URL, status: sourceStatus.ogun },
            { name: "NipeX", url: NIPEX_URL, status: sourceStatus.nipex },
            { name: "Benue State Public Procurement Commission", url: BENUE_URL, status: sourceStatus.benue },
        { name: "Anambra State Bureau of Public Procurement", url: ANAMBRA_URL, status: sourceStatus.anambra },
        { name: "NOCOPO / OCDS 2026 historical dataset (not a live tender feed)", url: OCP_DATASET_PAGE, status: sourceStatus.ocp },
          ],
          source_errors: sourceErrors,
          counts,
        diagnostics,
          candidates,
          automatic_prospect_creation: false,
          outbound_messaging_enabled: false,
          coverage_note: "Five connected live procurement feeds: Lagos PPA, Ogun State eProcurement, NipeX, Benue State and Anambra State. NOCOPO/OCDS is a separate historical intelligence dataset, not a live tender feed. Other state and FCT live feeds, private-sector discovery and dedicated telecom procurement feeds are not yet connected.",
        },
      })
      .eq("id", runId);

    if (updateRunError) {
      throw new Error(`Unable to save discovery results: ${updateRunError.message}`);
    }
    const { data: finishData, error: finishError } = await supabaseAdmin.rpc("finish_growth_job", {
      p_job_id: claimedJob.job_id,
      p_claim_token: claimedJob.claim_token,
      p_result: "completed",
      p_error: null,
    });

    if (finishError || finishData !== true) {
      throw new Error(
        `Unable to confirm discovery job completion: ${finishError?.message ?? "Database did not confirm completion."}`,
      );
    }

    return respond({
      message: "Nigeria discovery scan completed for five connected live feeds and the separate historical NOCOPO/OCDS dataset. OCDS records require manual verification and are not treated as open tenders.",
      processed: true,
      run_id: runId,
      counts,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown worker error";

    if (runId) {
      await supabaseAdmin
        .from("growth_agent_runs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_message: message.slice(0, 2000),
          summary: "Discovery scan failed. No prospects or opportunities were automatically created.",
        })
        .eq("id", runId);
    }

    if (claimedJob) {
      const { data: failureFinishData, error: finishError } = await supabaseAdmin.rpc("finish_growth_job", {
        p_job_id: claimedJob.job_id,
        p_claim_token: claimedJob.claim_token,
        p_result: "failed",
        p_error: message.slice(0, 2000),
      });

      if (finishError || failureFinishData !== true) {
        console.error(
          "Growth job failure finalization was not confirmed:",
          finishError?.message ?? "Database did not confirm failure finalization.",
        );
      }
    }

    console.error("Market Discovery worker failed:", message);
    return respond({ error: "Market Discovery worker failed." }, 500);
  }
}






export async function GET(request: NextRequest) {
  const expectedCronSecret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  const providedCronSecret = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (
    !expectedCronSecret ||
    expectedCronSecret.length < 32 ||
    !providedCronSecret ||
    !safeSecretMatch(providedCronSecret, expectedCronSecret)
  ) {
    return respond({ error: "Scheduled worker authentication failed." }, 401);
  }

  const workerSecret = process.env.SAMIZ_GROWTH_WORKER_SECRET;
  if (!workerSecret || workerSecret.length < 32) {
    return respond({ error: "Worker configuration is incomplete." }, 503);
  }

  try {
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const idempotencyKey = `market-discovery:${day}:nigeria`;
    const payload = {
      scope: "Nigeria",
      country: "Nigeria",
      segments: [
        "facility_management",
        "property_developers_and_managers",
        "electrical_contractors_and_consultants",
        "solar_epc_and_installers",
        "commercial_and_industrial_buyers",
        "homeowners_and_landlords",
        "private_project_owners",
      ],
      priorities: [
        "public_rfq",
        "tender",
        "quotation_request",
        "announced_project",
        "explicit_installation_requirement",
        "maintenance_requirement",
      ],
      require_source_evidence: true,
      create_prospects_automatically: false,
      outbound_messaging_enabled: false,
    };

    const { data: queuedJob, error: queueError } = await supabaseAdmin
      .from("growth_jobs")
      .insert({
        job_type: "market_discovery",
        status: "queued",
        priority: 50,
        payload,
        idempotency_key: idempotencyKey,
        max_attempts: 3,
      })
      .select("id, status")
      .single();

    if (queueError?.code === "23505") {
      const { data: existing, error: lookupError } = await supabaseAdmin
        .from("growth_jobs")
        .select("id, status")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (lookupError) {
        console.error("Scheduled discovery lookup failed:", lookupError.message);
        return respond({ error: "Unable to verify scheduled discovery job." }, 500);
      }

      if (existing?.status === "completed") {
        return respond({
          message: "Today's scheduled Nigeria discovery scan is already completed.",
          processed: false,
          duplicate: true,
        });
      }

      if (existing && ["queued", "processing"].includes(existing.status)) {
        if (existing.status === "processing") {
          return respond({
            message: "Today's Nigeria discovery job is already processing.",
            processed: false,
            duplicate: true,
          });
        }
      } else {
        const retryKey = `${idempotencyKey}:retry:${crypto.randomUUID()}`;
        const { error: retryError } = await supabaseAdmin
          .from("growth_jobs")
          .insert({
            job_type: "market_discovery",
            status: "queued",
            priority: 50,
            payload,
            idempotency_key: retryKey,
            max_attempts: 3,
          });

        if (retryError) {
          console.error("Scheduled discovery retry enqueue failed:", retryError.message);
          return respond({ error: "Unable to queue scheduled discovery retry." }, 500);
        }
      }
    } else if (queueError) {
      console.error("Scheduled discovery enqueue failed:", queueError.message);
      return respond({ error: "Unable to queue scheduled discovery." }, 500);
    }

    return POST(new NextRequest(request.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${workerSecret}`,
      },
    }));
  } catch (error) {
    console.error(
      "Scheduled discovery failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return respond({ error: "Scheduled discovery could not be started." }, 500);
  }
}