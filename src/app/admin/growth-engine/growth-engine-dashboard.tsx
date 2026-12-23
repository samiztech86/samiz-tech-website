"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { GROWTH_SECTORS } from "@/lib/growth-engine/sector-intelligence";

type Prospect = {
  id: string;
  entity_type: "business" | "individual";
  display_name: string;
  company_name: string | null;
  industry: string | null;
  segment: string | null;
  location: string | null;
  state: string | null;
  lifecycle_status: string;
  qualification_level: string;
  priority: string;
  buyer_score: number | null;
  source_type: string | null;
  source_url: string | null;
  notes: string | null;
  created_at: string;
};

type Opportunity = {
  id: string;
  prospect_id: string;
  opportunity_type: string;
  title: string;
  description: string | null;
  location: string | null;
  state: string | null;
  buying_intent: string;
  estimated_value: number | string | null;
  currency: string;
  source_url: string | null;
  status: string;
  created_at: string;
};

type MarketplaceProductMatch = {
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
type DiscoveryCandidate = {
  id: string;
  run_id: string | null;
  last_seen_at: string;
  source_name: string;
  title: string;
  source_url: string;
  published_at: string | null;
  relevance_score: number;
  matched_terms: string[];
  closing_date: string | null;
  closing_status: "open" | "expired" | "manual_review";
  excerpt: string;
  candidate_data: Record<string, unknown>;
  review_status: "pending" | "approved" | "rejected" | "converted";
  review_note: string | null;
};
const candidateCategoryOptions = [
  { value: "solar_and_storage", label: "Solar & storage" },
  { value: "generators_and_backup_power", label: "Generators & backup power" },
  { value: "cables_and_accessories", label: "Cables & accessories" },
  { value: "electrical_engineering", label: "Electrical engineering" },
  { value: "telecom_power_infrastructure", label: "Telecom power" },
  { value: "facility_maintenance", label: "Facility maintenance" },
];

function getCandidateCategories(candidate: DiscoveryCandidate): string[] {
  const categories = candidate.candidate_data.product_categories;

  return Array.isArray(categories)
    ? categories.filter((category): category is string => typeof category === "string")
    : [];
}
type CandidateSectorIntelligence = {
  sectors: Array<{ sectorId: string; sectorName: string; score: number; matchedTerms: string[] }>;
  intents: string[];
  primarySector: string | null;
  totalScore: number;
  buyingSignalScore: number;
  evidenceTerms: string[];
  demandStrength: "high" | "medium" | "early";
  requiresHumanReview: true;
};

function getCandidateSectorIntelligence(candidate: DiscoveryCandidate): CandidateSectorIntelligence | null {
  const value = candidate.candidate_data.sector_intelligence;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.sectors) || !Array.isArray(data.intents)) return null;
  return data as CandidateSectorIntelligence;
}

type Metrics = {
  totalProspects: number;
  qualifiedProspects: number;
  highIntentProspects: number;
  openOpportunities: number;
};

const emptyMetrics: Metrics = {
  totalProspects: 0,
  qualifiedProspects: 0,
  highIntentProspects: 0,
  openOpportunities: 0,
};


const levelStyles: Record<string, string> = {
  unqualified: "bg-slate-100 text-slate-700",
  potential: "bg-sky-100 text-sky-800",
  strong: "bg-blue-100 text-blue-800",
  high_intent: "bg-emerald-100 text-emerald-800",
};

const initialForm = {
  entity_type: "business",
  display_name: "",
  company_name: "",
  industry: "Electrical engineering",
  segment: "Commercial / industrial buyer",
  location: "",
  state: "Lagos",
  source_type: "Manual research",
  source_url: "",
  qualification_level: "unqualified",
  priority: "normal",
  notes: "",
};

const initialOpportunityForm = {
  prospect_id: "",
  opportunity_type: "electrical_installation",
  title: "",
  description: "",
  location: "",
  state: "Lagos",
  buying_intent: "potential",
  estimated_value: "",
  currency: "NGN",
  source_url: "",
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
}
function formatCandidateClosingStatus(candidate: Pick<DiscoveryCandidate, "closing_date" | "closing_status">) {
  if (candidate.closing_status === "manual_review") {
    return "Historical record | Manual verification";
  }

  if (!candidate.closing_date) {
    return "Deadline unavailable";
  }

  const timestamp = Date.parse(candidate.closing_date);
  if (Number.isNaN(timestamp)) {
    return "Deadline unavailable";
  }

  const dateLabel = formatDate(candidate.closing_date);
  return timestamp < Date.now() ? `Closed ${dateLabel}` : `Closes ${dateLabel}`;
}

type DiscoveryRun = {
  id: string;
  job_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  status: string;
  job_status: string | null;
  records_processed: number;
  summary: string | null;
  error_message: string | null;
  counts: Record<string, unknown>;
  source_errors: Record<string, string | null>;
};

type DiscoverySourceRun = {
  id: string;
  scan_status: string;
  started_at: string | null;
  finished_at: string | null;
  records_fetched: number;
  candidates_accepted: number;
  error_message: string | null;
};

type DiscoverySource = {
  id: string;
  source_key: string;
  source_name: string;
  source_url: string;
  source_type: string;
  country_code: string;
  regions: string[];
  sector_coverage: string[];
  is_enabled: boolean;
  scan_interval_minutes: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  consecutive_failures: number;
  total_attempts: number;
  total_successes: number;
  total_failures: number;
  total_records_fetched: number;
  total_candidates_accepted: number;
  last_error: string | null;
  recent_runs: DiscoverySourceRun[];
};

type DiscoverySourceSummary = {
  total: number;
  enabled: number;
  disabled: number;
  failing: number;
};
export default function GrowthEngineDashboard() {
  const [metrics, setMetrics] = useState<Metrics>(emptyMetrics);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [discoveryRuns, setDiscoveryRuns] = useState<DiscoveryRun[]>([]);
  const [discoverySources, setDiscoverySources] = useState<DiscoverySource[]>([]);
  const [discoverySourceSummary, setDiscoverySourceSummary] = useState<DiscoverySourceSummary>({ total: 0, enabled: 0, disabled: 0, failing: 0 });
  const [updatingSourceKey, setUpdatingSourceKey] = useState<string | null>(null);
  const [sourceManagementError, setSourceManagementError] = useState("");
  const [candidateRunFilter, setCandidateRunFilter] = useState("latest");
  const [candidateCategoryFilter, setCandidateCategoryFilter] = useState("all");
  const [candidateSectorFilter, setCandidateSectorFilter] = useState("all");
  const latestRunId = useMemo(() => candidates.reduce<string | null>((latest, candidate) => {
    if (!candidate.run_id) return latest;
    if (!latest) return candidate.run_id;
    const latestSeen = Math.max(...candidates.filter((item) => item.run_id === latest).map((item) => Date.parse(item.last_seen_at) || 0));
    return (Date.parse(candidate.last_seen_at) || 0) > latestSeen ? candidate.run_id : latest;
  }, null), [candidates]);
  const runScopedCandidates = useMemo(() => candidateRunFilter === "all" ? candidates : candidates.filter((candidate) => candidate.run_id === latestRunId), [candidates, candidateRunFilter, latestRunId]);
  const [reviewingCandidateId, setReviewingCandidateId] = useState<string | null>(null);
  const [candidateReviewError, setCandidateReviewError] = useState("");
  const [candidateReviewMessage, setCandidateReviewMessage] = useState("");
  const filteredCandidates = useMemo(
    () => runScopedCandidates.filter((candidate) =>
      candidateCategoryFilter === "all" ||
      (candidateCategoryFilter === "all" || getCandidateCategories(candidate).includes(candidateCategoryFilter)) &&
      (candidateSectorFilter === "all" || getCandidateSectorIntelligence(candidate)?.sectors.some((sector) => sector.sectorId === candidateSectorFilter))
    ),
    [runScopedCandidates, candidateCategoryFilter, candidateSectorFilter],
  );
  const [showOpportunityForm, setShowOpportunityForm] = useState(false);
  const [opportunityForm, setOpportunityForm] = useState(initialOpportunityForm);
  const [savingOpportunity, setSavingOpportunity] = useState(false);
  const [savingOpportunityId, setSavingOpportunityId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [queueingDiscovery, setQueueingDiscovery] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState("");
  const [discoveryError, setDiscoveryError] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");

  const loadData = useCallback(async (refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const response = await fetch("/api/admin/growth-engine", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load Growth Engine.");
      setMetrics(data.metrics ?? emptyMetrics);
      setProspects(Array.isArray(data.prospects) ? data.prospects : []);

      const opportunitiesResponse = await fetch("/api/admin/growth-engine/opportunities", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (opportunitiesResponse.status === 401 || opportunitiesResponse.status === 403) {
        window.location.replace("/admin/login");
        return;
      }
      const opportunitiesData = await opportunitiesResponse.json();
      if (!opportunitiesResponse.ok) {
        throw new Error(opportunitiesData.error || "Unable to load opportunities.");
      }
      setOpportunities(Array.isArray(opportunitiesData.opportunities) ? opportunitiesData.opportunities : []);

      const candidatesResponse = await fetch("/api/admin/growth-engine/discovery-candidates", {
        credentials: "same-origin",
        cache: "no-store",
      });

      if (candidatesResponse.status === 401 || candidatesResponse.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const candidatesData = await candidatesResponse.json();

      if (!candidatesResponse.ok) {
        throw new Error(candidatesData.error || "Unable to load discovery candidates.");
      }

      setCandidates(Array.isArray(candidatesData.candidates) ? candidatesData.candidates : []);

      const runsResponse = await fetch("/api/admin/growth-engine/runs", {
        credentials: "same-origin",
        cache: "no-store",
      });

      if (runsResponse.status === 401 || runsResponse.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const runsData = await runsResponse.json();

      if (!runsResponse.ok) {
        throw new Error(runsData.error || "Unable to load discovery run history.");
      }

      setDiscoveryRuns(Array.isArray(runsData.runs) ? runsData.runs : []);
      const sourcesResponse = await fetch("/api/admin/growth-engine/sources", {
        credentials: "same-origin",
        cache: "no-store",
      });

      if (sourcesResponse.status === 401 || sourcesResponse.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const sourcesData = await sourcesResponse.json();

      if (!sourcesResponse.ok) {
        throw new Error(sourcesData.error || "Unable to load discovery sources.");
      }

      setDiscoverySources(Array.isArray(sourcesData.sources) ? sourcesData.sources : []);
      setDiscoverySourceSummary(sourcesData.summary ?? { total: 0, enabled: 0, disabled: 0, failing: 0 });
      setSourceManagementError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Growth Engine.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadData]);

  async function toggleDiscoverySource(source: DiscoverySource) {
    if (updatingSourceKey) return;

    setUpdatingSourceKey(source.source_key);
    setSourceManagementError("");

    try {
      const response = await fetch("/api/admin/growth-engine/sources", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_key: source.source_key,
          enabled: !source.is_enabled,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to update discovery source.");
      }

      setDiscoverySources((current) =>
        current.map((item) =>
          item.source_key === source.source_key
            ? { ...item, is_enabled: data.source.is_enabled }
            : item,
        ),
      );

      setDiscoverySourceSummary((current) => ({
        ...current,
        enabled: current.enabled + (data.source.is_enabled ? 1 : -1),
        disabled: current.disabled + (data.source.is_enabled ? -1 : 1),
      }));
    } catch (err) {
      setSourceManagementError(
        err instanceof Error ? err.message : "Unable to update discovery source.",
      );
    } finally {
      setUpdatingSourceKey(null);
    }
  }
  async function queueNigeriaDiscovery() {
    if (queueingDiscovery) return;

    setQueueingDiscovery(true);
    setDiscoveryMessage("");
    setDiscoveryError("");

    try {
      const response = await fetch("/api/admin/growth-engine/discovery", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "Nigeria" }),
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to queue Nigeria discovery.");
      }

      setDiscoveryMessage(data.message || "Nigeria discovery job queued.");
      await loadData(true);
    } catch (err) {
      setDiscoveryError(
        err instanceof Error ? err.message : "Unable to queue Nigeria discovery.",
      );
    } finally {
      setQueueingDiscovery(false);
    }
  }
  async function reviewDiscoveryCandidate(
    candidate: DiscoveryCandidate,
    reviewStatus: "approved" | "rejected",
  ) {
    if (reviewingCandidateId) return;

    setReviewingCandidateId(candidate.id);
    setCandidateReviewError("");
    setCandidateReviewMessage("");

    try {
      const response = await fetch(
        `/api/admin/growth-engine/discovery-candidates/${candidate.id}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            review_status: reviewStatus,
            review_note: candidate.review_note,
          }),
        },
      );

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to update candidate review.");
      }

      setCandidates((current) =>
        current.map((item) =>
          item.id === candidate.id
            ? { ...item, ...data.candidate }
            : item,
        ),
      );

      setCandidateReviewMessage(
        reviewStatus === "approved"
          ? "Candidate approved for further qualification."
          : "Candidate rejected.",
      );
    } catch (err) {
      setCandidateReviewError(
        err instanceof Error ? err.message : "Unable to update candidate review.",
      );
    } finally {
      setReviewingCandidateId(null);
    }
  }
  async function createProspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const isEditing = Boolean(editingId);
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(
        isEditing
          ? `/api/admin/growth-engine/prospects/${editingId}`
          : "/api/admin/growth-engine",
        {
          method: isEditing ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );

      const data = await response.json();

      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }

      if (!response.ok) {
        throw new Error(data.error || (isEditing ? "Unable to update prospect." : "Unable to create prospect."));
      }

      setForm(initialForm);
      setEditingId(null);
      setShowForm(false);
      setNotice(isEditing ? "Prospect updated successfully." : "Prospect registered successfully.");
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save prospect.");
    } finally {
      setSaving(false);
    }
  }

  function startEditing(prospect: Prospect) {
    setForm({
      entity_type: prospect.entity_type,
      display_name: prospect.display_name ?? "",
      company_name: prospect.company_name ?? "",
      industry: prospect.industry ?? "",
      segment: prospect.segment ?? "Other",
      location: prospect.location ?? "",
      state: prospect.state ?? "",
      source_type: prospect.source_type ?? "Other public source",
      source_url: prospect.source_url ?? "",
      qualification_level: prospect.qualification_level ?? "unqualified",
      priority: prospect.priority ?? "normal",
      notes: prospect.notes ?? "",
    });

    setEditingId(prospect.id);
    setShowForm(true);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function updateProspect(id: string, field: "qualification_level" | "priority", value: string) {
    setSavingId(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/growth-engine/prospects/${id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) {
        window.location.replace("/admin/login");
        return;
      }
      if (!response.ok) throw new Error(data.error || "Unable to update prospect.");
      setProspects((current) => current.map((item) => item.id === id ? data.prospect : item));
      setNotice("Prospect updated.");
      void loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update prospect.");
    } finally {
      setSavingId(null);
    }
  }

  const visibleProspects = useMemo(() => {
    const query = search.trim().toLowerCase();
    return prospects.filter((item) => {
      const matchesQuery = !query || [
        item.display_name, item.company_name, item.industry, item.segment,
        item.location, item.state, item.source_type,
      ].some((value) => value?.toLowerCase().includes(query));
      return matchesQuery && (levelFilter === "all" || item.qualification_level === levelFilter);
    });
  }, [prospects, search, levelFilter]);

  async function createOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingOpportunity) return;

    setSavingOpportunity(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/admin/growth-engine/opportunities", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...opportunityForm,
          estimated_value: opportunityForm.estimated_value.trim()
            ? Number(opportunityForm.estimated_value)
            : null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save opportunity.");

      setOpportunityForm(initialOpportunityForm);
      setShowOpportunityForm(false);
      setNotice("Opportunity registered successfully.");
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save opportunity.");
    } finally {
      setSavingOpportunity(false);
    }
  }

  async function updateOpportunity(id: string, field: "status" | "buying_intent", value: string) {
    if (savingOpportunityId) return;

    setSavingOpportunityId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/admin/growth-engine/opportunities/${id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update opportunity.");

      setOpportunities((current) =>
        current.map((item) => item.id === id ? data.opportunity : item)
      );
      setNotice("Opportunity updated.");
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update opportunity.");
    } finally {
      setSavingOpportunityId(null);
    }
  }

  return (
    <main className="min-h-screen w-full bg-[#EFF6FF] px-4 py-8 text-[#172033] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <header className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-800">Samiz Tech Engineering Ltd</p>
            <h1 className="mt-2 text-3xl font-bold text-[#172554]">Growth Engine</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              Discover project demand, qualify buyers and manage the pipeline for electrical engineering, solar EPC and energy infrastructure.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/admin" className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50">Admin home</a>
            <a href="/admin/marketplace" className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50">Marketplace</a>
            <a href="/admin/operations" className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50">Operations</a>
            <button onClick={() => void loadData(true)} disabled={refreshing || loading} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{refreshing ? "Refreshing..." : "Refresh"}</button>
            <button onClick={() => { setShowForm((value) => { if (value) { setEditingId(null); setForm(initialForm); return false; } setEditingId(null); setForm(initialForm); return true; }); }} className="rounded-lg bg-[#172554] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-950">{showForm ? "Close form" : "Add prospect"}</button>
          </div>
        </header>

        <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Total prospects", metrics.totalProspects, "All registered businesses and individuals"],
            ["Qualified prospects", metrics.qualifiedProspects, "Potential, strong and high-intent"],
            ["High-intent prospects", metrics.highIntentProspects, "Explicit or immediate buying signals"],
            ["Open opportunities", metrics.openOpportunities, "Identified through quoted stages"],
          ].map(([label, value, detail]) => (
            <article key={String(label)} className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-600">{label}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-[#172554]">{loading ? "..." : value}</p>
              <p className="mt-1 text-xs text-slate-500">{detail}</p>
            </article>
          ))}
        </section>

        {error && <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        {showForm && (
          <section className="mt-6 rounded-xl border border-blue-100 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-[#172554]">{editingId ? "Edit prospect" : "Register a prospect"}</h2>
              <p className="mt-1 text-sm text-slate-600">Record the source and buying context. Only add contact details when necessary and lawfully obtained.</p>
            </div>
            <form onSubmit={createProspect} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <label className="text-sm font-medium text-slate-700">Prospect type
                <select value={form.entity_type} onChange={(e) => setForm({ ...form, entity_type: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="business">Business / organisation</option><option value="individual">Individual / private client</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Name *
                <input required minLength={2} maxLength={180} value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Organisation or prospect name" />
              </label>
              <label className="text-sm font-medium text-slate-700">Company name
                <input maxLength={180} value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-medium text-slate-700">Industry
                <input maxLength={120} value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-medium text-slate-700">Segment
                <select value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option>Commercial / industrial buyer</option><option>Facility management</option><option>Property developer / manager</option><option>Homeowner / landlord</option><option>Private project owner</option><option>Electrical contractor / consultant</option><option>Solar EPC / installer</option><option>Construction / renovation</option><option>Government / institutional</option><option>Other</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Location
                <input maxLength={180} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="City / LGA / area" />
              </label>
              <label className="text-sm font-medium text-slate-700">State
                <input maxLength={80} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="text-sm font-medium text-slate-700">Source type
                <select value={form.source_type} onChange={(e) => setForm({ ...form, source_type: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option>Manual research</option><option>Public RFQ / tender</option><option>Project announcement</option><option>Inbound enquiry</option><option>Referral</option><option>Existing customer</option><option>Other public source</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Source URL
                <input type="url" maxLength={2000} value={form.source_url} onChange={(e) => setForm({ ...form, source_url: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="https://" />
              </label>
              <label className="text-sm font-medium text-slate-700">Initial qualification
                <select value={form.qualification_level} onChange={(e) => setForm({ ...form, qualification_level: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="unqualified">Unqualified</option><option value="potential">Potential</option><option value="strong">Strong</option><option value="high_intent">High intent</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Priority
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-3">Project / buying evidence and internal notes
                <textarea maxLength={5000} rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="What project need or buying signal was identified? Avoid unsupported assumptions." />
              </label>
              <div className="flex flex-wrap items-center gap-3 md:col-span-2 xl:col-span-3">
                <button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{saving ? "Saving..." : editingId ? "Save changes" : "Save prospect"}</button>
                <button type="button" onClick={() => { setShowForm(false); setEditingId(null); setForm(initialForm); }} className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              </div>
            </form>
          </section>
        )}

        <section className="mt-7 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 md:flex-row md:items-center">
            <div><h2 className="text-lg font-bold text-[#172554]">Prospect register</h2><p className="mt-1 text-sm text-slate-600">Most recently registered prospects, with qualification controls.</p></div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search prospects..." className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="all">All qualifications</option><option value="unqualified">Unqualified</option><option value="potential">Potential</option><option value="strong">Strong</option><option value="high_intent">High intent</option>
              </select>
            </div>
          </div>
          {loading ? <p className="p-8 text-center text-sm text-slate-500">Loading prospects...</p> : visibleProspects.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No matching prospects. Add a prospect to begin building the pipeline.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                  <tr><th className="px-5 py-3">Prospect</th><th className="px-5 py-3">Segment / location</th><th className="px-5 py-3">Source</th><th className="px-5 py-3">Buyer score</th><th className="px-5 py-3">Qualification</th><th className="px-5 py-3">Priority</th><th className="px-5 py-3">Added</th><th className="px-5 py-3">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleProspects.map((prospect) => (
                    <tr key={prospect.id} className="align-top hover:bg-blue-50/40">
                      <td className="px-5 py-4"><p className="font-semibold text-[#172554]">{prospect.display_name}</p><p className="mt-1 text-xs text-slate-500">{prospect.entity_type === "individual" ? "Individual / private client" : prospect.company_name || "Business / organisation"}</p>{prospect.industry && <p className="mt-1 text-xs text-slate-500">{prospect.industry}</p>}</td>
                      <td className="px-5 py-4"><p>{prospect.segment || "Unspecified"}</p><p className="mt-1 text-xs text-slate-500">{[prospect.location, prospect.state].filter(Boolean).join(", ") || "Location not specified"}</p></td>
                      <td className="px-5 py-4"><p>{prospect.source_type || "Not recorded"}</p>{prospect.source_url && <a href={prospect.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-block max-w-[220px] truncate text-xs text-blue-700 underline">View source</a>}</td>
                      <td className="px-5 py-4"><span className="font-semibold text-[#172554]">{prospect.buyer_score === null || prospect.buyer_score === undefined ? "Not scored" : `${prospect.buyer_score}/100`}</span></td>
                      <td className="px-5 py-4"><select aria-label={`Qualification for ${prospect.display_name}`} disabled={savingId === prospect.id} value={prospect.qualification_level} onChange={(e) => void updateProspect(prospect.id, "qualification_level", e.target.value)} className={`rounded-full border-0 px-3 py-1.5 text-xs font-semibold ${levelStyles[prospect.qualification_level] || "bg-slate-100"}`}><option value="unqualified">Unqualified</option><option value="potential">Potential</option><option value="strong">Strong</option><option value="high_intent">High intent</option></select></td>
                      <td className="px-5 py-4"><select aria-label={`Priority for ${prospect.display_name}`} disabled={savingId === prospect.id} value={prospect.priority} onChange={(e) => void updateProspect(prospect.id, "priority", e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></td>
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">{formatDate(prospect.created_at)}</td>
                      <td className="px-5 py-4"><button type="button" onClick={() => startEditing(prospect)} className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50">Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing up to 100 recent prospects. Prospect records do not create marketing consent or authorize automated outreach.</div>
        </section>

        <section className="mt-7 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-[#172554]">Opportunity register</h2>
              <p className="mt-1 text-sm text-slate-600">Track evidenced project requirements, procurement activity and sales progress against registered prospects.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowOpportunityForm((value) => !value);
                setOpportunityForm(initialOpportunityForm);
              }}
              disabled={prospects.length === 0}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showOpportunityForm ? "Close form" : "Add opportunity"}
            </button>
          </div>

          {showOpportunityForm && (
            <form onSubmit={createOpportunity} className="grid gap-4 border-b border-slate-200 bg-slate-50 p-5 md:grid-cols-2 xl:grid-cols-3">
              <label className="text-sm font-medium text-slate-700">
                Link to prospect *
                <select required value={opportunityForm.prospect_id} onChange={(e) => setOpportunityForm({ ...opportunityForm, prospect_id: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Select a prospect</option>
                  {prospects.map((prospect) => <option key={prospect.id} value={prospect.id}>{prospect.display_name}</option>)}
                </select>
              </label>

              <label className="text-sm font-medium text-slate-700">
                Opportunity type *
                <select required value={opportunityForm.opportunity_type} onChange={(e) => setOpportunityForm({ ...opportunityForm, opportunity_type: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="rfq">Request for quotation</option>
                  <option value="tender">Tender</option>
                  <option value="solar_installation">Solar installation</option>
                  <option value="electrical_installation">Electrical installation</option>
                  <option value="backup_power">Backup power</option>
                  <option value="energy_storage">Energy storage</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="consultancy">Engineering consultancy</option>
                  <option value="construction">Construction</option>
                  <option value="renovation">Renovation</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-1">
                Opportunity title *
                <input required minLength={3} maxLength={180} value={opportunityForm.title} onChange={(e) => setOpportunityForm({ ...opportunityForm, title: e.target.value })} placeholder="e.g. 50kW solar and battery installation" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <label className="text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-3">
                Requirement / project details
                <textarea rows={3} maxLength={5000} value={opportunityForm.description} onChange={(e) => setOpportunityForm({ ...opportunityForm, description: e.target.value })} placeholder="Record the actual requirement and relevant project details." className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <label className="text-sm font-medium text-slate-700">
                Project location
                <input maxLength={160} value={opportunityForm.location} onChange={(e) => setOpportunityForm({ ...opportunityForm, location: e.target.value })} placeholder="City / area" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <label className="text-sm font-medium text-slate-700">
                State
                <input maxLength={100} value={opportunityForm.state} onChange={(e) => setOpportunityForm({ ...opportunityForm, state: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <label className="text-sm font-medium text-slate-700">
                Buying intent *
                <select required value={opportunityForm.buying_intent} onChange={(e) => setOpportunityForm({ ...opportunityForm, buying_intent: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="low">Low</option>
                  <option value="potential">Potential</option>
                  <option value="strong">Strong</option>
                  <option value="high">High intent</option>
                </select>
              </label>

              <label className="text-sm font-medium text-slate-700">
                Estimated value
                <input type="number" min="0" step="0.01" value={opportunityForm.estimated_value} onChange={(e) => setOpportunityForm({ ...opportunityForm, estimated_value: e.target.value })} placeholder="Optional" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <label className="text-sm font-medium text-slate-700 md:col-span-2">
                Evidence / source URL
                <input type="url" maxLength={2000} value={opportunityForm.source_url} onChange={(e) => setOpportunityForm({ ...opportunityForm, source_url: e.target.value })} placeholder="https://..." className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
              </label>

              <div className="flex items-end gap-2 md:col-span-2 xl:col-span-3">
                <button disabled={savingOpportunity} className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{savingOpportunity ? "Saving..." : "Save opportunity"}</button>
                <button type="button" onClick={() => { setShowOpportunityForm(false); setOpportunityForm(initialOpportunityForm); }} className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-white">Cancel</button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="p-8 text-center text-sm text-slate-500">Loading opportunities...</p>
          ) : opportunities.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No opportunities recorded yet. Add a project requirement when there is supporting evidence of a genuine need or procurement activity.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Opportunity</th>
                    <th className="px-5 py-3">Prospect</th>
                    <th className="px-5 py-3">Buying intent</th>
                    <th className="px-5 py-3">Estimated value</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {opportunities.map((opportunity) => {
                    const linkedProspect = prospects.find((item) => item.id === opportunity.prospect_id);
                    return (
                      <tr key={opportunity.id} className="align-top hover:bg-blue-50/40">
                        <td className="px-5 py-4">
                          <p className="font-semibold text-[#172554]">{opportunity.title}</p>
                          <p className="mt-1 text-xs text-slate-500">{opportunity.opportunity_type.replaceAll("_", " ")}</p>
                          {opportunity.description && <p className="mt-2 max-w-md text-xs leading-5 text-slate-600">{opportunity.description}</p>}
                          {opportunity.source_url && <a href={opportunity.source_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-blue-700 underline">View evidence</a>}
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium">{linkedProspect?.display_name || "Prospect not in current list"}</p>
                          <p className="mt-1 text-xs text-slate-500">{[opportunity.location, opportunity.state].filter(Boolean).join(", ") || "Location not specified"}</p>
                        </td>
                        <td className="px-5 py-4">
                          <select aria-label={`Buying intent for ${opportunity.title}`} disabled={savingOpportunityId === opportunity.id} value={opportunity.buying_intent} onChange={(e) => void updateOpportunity(opportunity.id, "buying_intent", e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
                            <option value="low">Low</option>
                            <option value="potential">Potential</option>
                            <option value="strong">Strong</option>
                            <option value="high">High intent</option>
                          </select>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-700">
                          {opportunity.estimated_value === null || opportunity.estimated_value === "" ? "Not estimated" : `${opportunity.currency} ${Number(opportunity.estimated_value).toLocaleString("en-NG")}`}
                        </td>
                        <td className="px-5 py-4">
                          <select aria-label={`Status for ${opportunity.title}`} disabled={savingOpportunityId === opportunity.id} value={opportunity.status} onChange={(e) => void updateOpportunity(opportunity.id, "status", e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
                            <option value="identified">Identified</option>
                            <option value="reviewing">Reviewing</option>
                            <option value="qualified">Qualified</option>
                            <option value="quoted">Quoted</option>
                            <option value="won">Won</option>
                            <option value="lost">Lost</option>
                            <option value="expired">Expired</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">{formatDate(opportunity.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Only record a sales opportunity where the project need or procurement signal is supported by evidence. An opportunity does not imply permission to contact the prospect.</div>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          <article className="rounded-xl border border-blue-100 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-[#172554]">Discovery priorities</h2>
              <button
                type="button"
                onClick={queueNigeriaDiscovery}
                disabled={queueingDiscovery}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {queueingDiscovery ? "Queuing..." : "Queue Nigeria discovery"}
              </button>
            </div>
            {discoveryMessage && (
              <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                {discoveryMessage}
              </p>
            )}
            {discoveryError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                {discoveryError}
              </p>
            )}
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">
              <li>Public RFQs, tenders and requests for quotations.</li>
              <li>Announced construction, renovation and electrical projects.</li>
              <li>Solar PV, hybrid inverters, battery storage and backup-power requirements.</li>
              <li>Facility maintenance and commercial or industrial energy needs.</li>
              <li>Homeowners, landlords and private project owners with an evidenced engineering or energy requirement.</li>
              <li>Businesses, corporate procurement teams, industrial facilities, developers, contractors and institutional buyers seeking engineering, electrical or energy solutions.</li>
            </ul>
          </article>
          <article className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <h2 className="font-bold text-amber-950">Outreach control</h2>
            <p className="mt-2 text-sm leading-6 text-amber-900">Automated messaging is not enabled in this release. Publicly visible contact information is not, by itself, proof of consent. Record the applicable consent or legal basis, honour opt-outs and suppression records, and require approval before campaigns are activated.</p>
          </article>
        </section>

        <section className="mt-6 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-[#172554]">Discovery Run History</h2>
                <p className="mt-1 text-sm text-slate-500">Execution history for Nigeria discovery jobs, including source coverage and candidate changes.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {discoveryRuns.length} recent runs
              </span>
            </div>
          </div>

          {discoveryRuns.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">No discovery runs recorded yet. Queue Nigeria discovery to start a run.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {discoveryRuns.map((run) => {
                const runDate = run.started_at || run.created_at;
                const sourceMetrics = [
                  { label: "Lagos PPA", key: "lagos_fetched" },
                  { label: "Ogun eProcurement", key: "ogun_fetched" },
                  { label: "NipeX", key: "nipex_fetched" },
                  { label: "Benue procurement", key: "benue_fetched" },
                  { label: "Anambra procurement", key: "anambra_fetched" },
                  { label: "NOCOPO / OCDS (historical)", key: "ocp_records_scanned" },
                ];
                const failures = Object.entries(run.source_errors || {}).filter(([, message]) => Boolean(message));
                const status = run.status === "running" ? "processing" : run.status;
                const manualReview = run.counts?.candidates_requiring_manual_review ?? run.counts?.manual_review;

                return (
                  <article key={run.id} className="px-5 py-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {new Date(runDate).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {run.job_id ? `Job: ${run.job_id}` : "Discovery execution"}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        status === "completed" ? "bg-emerald-50 text-emerald-700" :
                        status === "failed" ? "bg-red-50 text-red-700" :
                        status === "processing" ? "bg-blue-50 text-blue-700" :
                        "bg-amber-50 text-amber-800"
                      }`}>
                        {status.toUpperCase()}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Live records scanned</p>
                        <p className="mt-1 text-xl font-bold text-slate-900">{run.records_processed ?? 0}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">New candidates</p>
                        <p className="mt-1 text-xl font-bold text-slate-900">
                          {String(run.counts?.new_candidates_discovered ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Existing candidates updated</p>
                        <p className="mt-1 text-xl font-bold text-slate-900">
                          {String(run.counts?.existing_candidates_updated ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Manual review required</p>
                        <p className="mt-1 text-xl font-bold text-slate-900">
                          {String(manualReview ?? 0)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Records scanned by source</h3>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {sourceMetrics.map((source) => (
                          <div key={source.key} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm">
                            <span className="text-slate-600">{source.label}</span>
                            <span className="font-semibold tabular-nums text-slate-900">
                              {String(run.counts?.[source.key] ?? 0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {failures.length > 0 ? (
                      <div className="mt-4 rounded-lg border border-red-100 bg-red-50 p-3">
                        <h3 className="text-sm font-semibold text-red-800">Source failures / timeouts</h3>
                        <ul className="mt-2 space-y-1 text-sm text-red-700">
                          {failures.map(([source, message]) => (
                            <li key={source}>
                              <span className="font-semibold">{source}:</span> {message}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-emerald-700">No source failures reported for this run.</p>
                    )}

                    {run.error_message && (
                      <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{run.error_message}</p>
                    )}
                    {run.summary && (
                      <p className="mt-3 text-sm leading-6 text-slate-600">{run.summary}</p>
                    )}
                    {run.finished_at && (
                      <p className="mt-2 text-xs text-slate-400">
                        Finished: {new Date(run.finished_at).toLocaleString("en-NG")}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        <section className="mt-6 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-[#172554]">Discovery Sources Management</h2>
                <p className="mt-1 text-sm text-slate-500">Monitor registered procurement and market-intelligence sources and control which sources the worker scans.</p>
              </div>
              <button type="button" onClick={() => void loadData(true)} disabled={refreshing} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {refreshing ? "Refreshing..." : "Refresh sources"}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Registered sources", value: discoverySourceSummary.total },
                { label: "Enabled", value: discoverySourceSummary.enabled },
                { label: "Disabled", value: discoverySourceSummary.disabled },
                { label: "With failures", value: discoverySourceSummary.failing },
              ].map((item) => (
                <div key={item.label} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">{item.label}</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{item.value}</p>
                </div>
              ))}
            </div>
          </div>

          {sourceManagementError && (
            <p role="alert" className="mx-5 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sourceManagementError}</p>
          )}

          {discoverySources.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              {loading ? "Loading discovery sources..." : "No discovery sources are registered."}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {discoverySources.map((source) => {
                const latest = source.recent_runs[0];
                const failing = source.consecutive_failures > 0;
                return (
                  <article key={source.id} className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-slate-900">{source.source_name}</h3>
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${source.is_enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                            {source.is_enabled ? "Enabled" : "Disabled"}
                          </span>
                          {failing && <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{source.consecutive_failures} consecutive failures</span>}
                        </div>
                        <p className="mt-1 break-all text-xs text-slate-500">{source.source_key} · {source.source_type.replaceAll("_", " ")}</p>
                        <a href={source.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-xs text-blue-700 hover:underline">{source.source_url}</a>
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleDiscoverySource(source)}
                        disabled={updatingSourceKey !== null}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${source.is_enabled ? "border border-red-200 text-red-700 hover:bg-red-50" : "bg-blue-700 text-white hover:bg-blue-800"}`}
                      >
                        {updatingSourceKey === source.source_key ? "Updating..." : source.is_enabled ? "Disable source" : "Enable source"}
                      </button>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div><p className="text-xs text-slate-500">Coverage</p><p className="mt-1 text-sm text-slate-800">{source.country_code} · {source.regions?.join(", ") || "Nationwide"}</p></div>
                      <div><p className="text-xs text-slate-500">Sectors</p><p className="mt-1 text-sm text-slate-800">{source.sector_coverage?.join(", ") || "Not specified"}</p></div>
                      <div><p className="text-xs text-slate-500">Scan interval</p><p className="mt-1 text-sm text-slate-800">{source.scan_interval_minutes} minutes</p></div>
                      <div><p className="text-xs text-slate-500">Last attempt</p><p className="mt-1 text-sm text-slate-800">{source.last_attempt_at ? new Date(source.last_attempt_at).toLocaleString("en-NG") : "Not yet scanned"}</p></div>
                      <div><p className="text-xs text-slate-500">Last successful scan</p><p className="mt-1 text-sm text-slate-800">{source.last_success_at ? new Date(source.last_success_at).toLocaleString("en-NG") : "No successful scan yet"}</p></div>
                      <div><p className="text-xs text-slate-500">Total records fetched</p><p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{source.total_records_fetched.toLocaleString("en-NG")}</p></div>
                      <div><p className="text-xs text-slate-500">Candidates accepted</p><p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{source.total_candidates_accepted.toLocaleString("en-NG")}</p></div>
                      <div><p className="text-xs text-slate-500">Scan totals</p><p className="mt-1 text-sm text-slate-800">{source.total_attempts} attempts · {source.total_successes} successful · {source.total_failures} failed</p></div>
                    </div>

                    {source.last_error && (
                      <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-700">Latest error: {source.last_error}</p>
                    )}

                    <div className="mt-4 rounded-lg border border-slate-100 p-3">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Recent scan history</h4>
                      {!source.recent_runs.length ? (
                        <p className="mt-2 text-xs text-slate-500">No scan history recorded yet.</p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {source.recent_runs.map((run) => (
                            <div key={run.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="text-slate-600">{run.started_at ? new Date(run.started_at).toLocaleString("en-NG") : "Time unavailable"}</span>
                              <span className="text-slate-600">{run.records_fetched} records · {run.candidates_accepted} accepted</span>
                              <span className={`font-semibold ${run.scan_status === "success" ? "text-emerald-700" : run.scan_status === "running" ? "text-blue-700" : "text-red-700"}`}>{run.scan_status.replaceAll("_", " ").toUpperCase()}</span>
                              {run.error_message && <p className="w-full text-red-700">{run.error_message}</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {latest?.finished_at && <p className="mt-2 text-right text-xs text-slate-400">Latest scan finished: {new Date(latest.finished_at).toLocaleString("en-NG")}</p>}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        <section className="mt-6 overflow-hidden rounded-xl border border-blue-100 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-bold text-[#172554]">Demand Radar</h2>
              <p className="mt-1 text-sm text-slate-500">Identify and review evidenced buying signals across six engineering and energy sectors.</p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              {candidates.filter((candidate) => candidate.review_status === "pending").length} pending
            </span>
          </div>

          {candidateReviewMessage && (
            <p role="status" className="mx-5 mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              {candidateReviewMessage}
            </p>
          )}
          {candidateReviewError && (
            <p role="alert" className="mx-5 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              {candidateReviewError}
            </p>
          )}

          {loading ? (
            <p className="p-8 text-center text-sm text-slate-500">Loading discovery candidates...</p>
          ) : candidates.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No discovery candidates yet. Queue Nigeria discovery to scan connected sources.</p>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-5 py-3">
                <div>
                  <label htmlFor="candidate-run-filter" className="mr-3 text-sm font-medium text-slate-700">Discovery run</label>
                  <select id="candidate-run-filter" value={candidateRunFilter} onChange={(event) => setCandidateRunFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
                    <option value="latest">Latest run ({runScopedCandidates.length})</option>
                    <option value="all">All candidates ({candidates.length})</option>
                  </select>
                </div>
                <div>
                <label htmlFor="candidate-category-filter" className="mr-3 text-sm font-medium text-slate-700">
                  Product category
                </label>
                <select
                  id="candidate-category-filter"
                  value={candidateCategoryFilter}
                  onChange={(event) => setCandidateCategoryFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  <option value="all">All categories ({candidates.length})</option>
                  {candidateCategoryOptions.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label} ({candidates.filter((candidate) => getCandidateCategories(candidate).includes(category.value)).length})
                    </option>
                  ))}
                </select>
                </div>
                <div>
                  <label htmlFor="candidate-sector-filter" className="mr-3 text-sm font-medium text-slate-700">Sector</label>
                  <select id="candidate-sector-filter" value={candidateSectorFilter} onChange={(event) => setCandidateSectorFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
                    <option value="all">All sectors</option>
                    {GROWTH_SECTORS.map((sector) => (
                      <option key={sector.id} value={sector.id}>
                        {sector.name} ({runScopedCandidates.filter((candidate) => getCandidateSectorIntelligence(candidate)?.sectors.some((item) => item.sectorId === sector.id)).length})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredCandidates.length === 0 ? (
                  <p className="p-6 text-center text-sm text-slate-500">No candidates match this category.</p>
                ) : filteredCandidates.map((candidate) => (
                <article key={candidate.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-6 text-slate-900">{candidate.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {candidate.source_name} | Relevance {candidate.relevance_score} | {formatCandidateClosingStatus(candidate)}
                      </p>
                    </div>
                    <a
                      href={candidate.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-medium text-blue-700 underline"
                    >
                      View source
                    </a>
                  </div>

                  {getCandidateCategories(candidate).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {getCandidateCategories(candidate).map((category) => (
                        <span key={category} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">
                          {candidateCategoryOptions.find((option) => option.value === category)?.label ?? category}
                        </span>
                      ))}
                    </div>
                  )}
                  {Array.isArray(candidate.candidate_data.marketplace_matches) &&
                    (candidate.candidate_data.marketplace_matches as MarketplaceProductMatch[]).length > 0 && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                      <p className="mb-3 text-xs font-bold uppercase tracking-wide text-emerald-900">
                        Matching Samiz marketplace products
                      </p>
                      <div className="space-y-3">
                        {(candidate.candidate_data.marketplace_matches as MarketplaceProductMatch[]).map((match) => (
                          <div key={match.product_id} className="rounded-lg border border-emerald-100 bg-white p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900">{match.name}</p>
                              <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">
                                {match.match_score}/100 match
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                              Supplier: {match.supplier_name}
                              {match.brand ? ` | ${match.brand}` : ""}
                              {match.model_number ? ` | ${match.model_number}` : ""}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                              <span>
                                {match.indicative_price != null
                                  ? `${match.currency} ${match.indicative_price.toLocaleString()}`
                                  : "Price on request"}
                              </span>
                              <span>{match.is_available ? "Availability listed" : "Availability unconfirmed"}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{match.match_reason}</p>
                            <a
                              href={`/marketplace/products/${encodeURIComponent(match.slug)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-block text-xs font-semibold text-blue-700 underline"
                            >
                              View marketplace product
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {candidate.excerpt && (
                    <p className="mt-3 text-sm leading-6 text-slate-700">{candidate.excerpt}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                  {(() => {
                    const intelligence = getCandidateSectorIntelligence(candidate);
                    if (!intelligence) return null;
                    return (
                      <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold uppercase tracking-wide text-blue-900">Demand intelligence</p>
                          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-blue-800">{intelligence.totalScore}/100 intelligence score</span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {intelligence.sectors.map((sector) => (
                            <span key={sector.sectorId} className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-900">{sector.sectorName} ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {sector.score}</span>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
                          <span>Buying signals: {intelligence.buyingSignalScore}/100</span>
                          <span>Demand strength: {intelligence.demandStrength}</span>
                          <span>Intent: {intelligence.intents.join(", ") || "Not established"}</span>
                        </div>
                        {intelligence.evidenceTerms.length > 0 && <p className="mt-2 text-xs text-slate-600">Intelligence evidence: {intelligence.evidenceTerms.join(", ")}</p>}
                        <p className="mt-2 text-xs font-medium text-amber-800">Human verification required before prospect conversion.</p>
                      </div>
                    );
                  })()}

                    <span>Matched terms: {candidate.matched_terms.join(", ") || "Not recorded"}</span>
                    {candidate.closing_date && <span>Closing date: {candidate.closing_date}</span>}
                    {candidate.published_at && <span>Published: {formatDate(candidate.published_at)}</span>}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Review: {candidate.review_status.replaceAll("_", " ")}
                    </span>

                    {candidate.review_status !== "converted" && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void reviewDiscoveryCandidate(candidate, "approved")}
                          disabled={reviewingCandidateId !== null}
                          className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          {reviewingCandidateId === candidate.id ? "Saving..." : "Approve for assessment"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewDiscoveryCandidate(candidate, "rejected")}
                          disabled={reviewingCandidateId !== null}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
            </div>
          )}

          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Approval is for further assessment only. It does not create a prospect or opportunity, submit a bid, or authorise outreach.
          </div>
        </section>
      </div>
    </main>
  );
}
