-- Samiz Tech Growth Engine
-- Initial schema only. Do not apply until reviewed.
-- All tables are service-role managed; no public or authenticated access.

create table if not exists public.growth_prospects (
    id uuid primary key default gen_random_uuid(),
    entity_type text not null check (entity_type in ('business', 'individual')),
    display_name text not null,
    company_name text,
    industry text,
    segment text,
    location text,
    state text,
    country text not null default 'Nigeria',
    lifecycle_status text not null default 'discovered'
        check (lifecycle_status in ('discovered', 'qualified', 'active', 'customer', 'disqualified', 'archived')),
    qualification_level text not null default 'unqualified'
        check (qualification_level in ('unqualified', 'potential', 'strong', 'high_intent')),
    priority text not null default 'normal'
        check (priority in ('low', 'normal', 'high', 'urgent')),
    source_type text,
    source_url text,
    dedupe_key text,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists growth_prospects_dedupe_key_uidx
    on public.growth_prospects (dedupe_key)
    where dedupe_key is not null;

create index if not exists growth_prospects_status_idx
    on public.growth_prospects (lifecycle_status, qualification_level, priority);

create index if not exists growth_prospects_location_idx
    on public.growth_prospects (state, location);


create table if not exists public.growth_contacts (
    id uuid primary key default gen_random_uuid(),
    prospect_id uuid not null references public.growth_prospects(id) on delete cascade,
    full_name text,
    role text,
    channel text not null check (channel in ('email', 'phone', 'whatsapp', 'website', 'social', 'other')),
    contact_value text not null,
    normalized_value text,
    source_url text,
    verification_status text not null default 'unverified'
        check (verification_status in ('unverified', 'verified', 'invalid', 'bounced')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint growth_contacts_id_prospect_unique
        unique (id, prospect_id)
);

create index if not exists growth_contacts_prospect_idx
    on public.growth_contacts (prospect_id);

create index if not exists growth_contacts_normalized_idx
    on public.growth_contacts (channel, normalized_value);


create table if not exists public.growth_opportunities (
    id uuid primary key default gen_random_uuid(),
    prospect_id uuid not null references public.growth_prospects(id) on delete cascade,
    opportunity_type text not null
        check (opportunity_type in ('rfq', 'tender', 'solar_installation', 'electrical_installation', 'backup_power', 'energy_storage', 'maintenance', 'consultancy', 'construction', 'renovation', 'other')),
    title text not null,
    description text,
    location text,
    state text,
    buying_intent text not null default 'potential'
        check (buying_intent in ('low', 'potential', 'strong', 'high')),
    estimated_value numeric(18,2),
    currency text not null default 'NGN',
    source_url text,
    discovered_at timestamptz not null default now(),
    status text not null default 'identified'
        check (status in ('identified', 'reviewing', 'qualified', 'quoted', 'won', 'lost', 'expired', 'rejected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint growth_opportunities_id_prospect_unique
        unique (id, prospect_id)
);

create index if not exists growth_opportunities_prospect_idx
    on public.growth_opportunities (prospect_id);

create index if not exists growth_opportunities_status_idx
    on public.growth_opportunities (status, buying_intent);


create table if not exists public.growth_evidence (
    id uuid primary key default gen_random_uuid(),
    prospect_id uuid not null references public.growth_prospects(id) on delete cascade,
    opportunity_id uuid,
    source_type text not null,
    source_url text,
    title text,
    excerpt text,
    relevance_summary text,
    confidence numeric(5,4) check (confidence between 0 and 1),
    captured_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    constraint growth_evidence_opportunity_prospect_fk
        foreign key (opportunity_id, prospect_id)
        references public.growth_opportunities (id, prospect_id)
        on delete set null (opportunity_id)
);

create index if not exists growth_evidence_prospect_idx
    on public.growth_evidence (prospect_id, captured_at desc);

create index if not exists growth_evidence_opportunity_idx
    on public.growth_evidence (opportunity_id);


create table if not exists public.growth_activities (
    id uuid primary key default gen_random_uuid(),
    prospect_id uuid not null references public.growth_prospects(id) on delete cascade,
    opportunity_id uuid,
    activity_type text not null,
    direction text check (direction in ('inbound', 'outbound', 'internal')),
    channel text,
    summary text not null,
    outcome text,
    performed_by text not null default 'system',
    created_at timestamptz not null default now(),
    constraint growth_activities_opportunity_prospect_fk
        foreign key (opportunity_id, prospect_id)
        references public.growth_opportunities (id, prospect_id)
        on delete set null (opportunity_id)
);

create index if not exists growth_activities_prospect_idx
    on public.growth_activities (prospect_id, created_at desc);


create table if not exists public.growth_consent_records (
    id uuid primary key default gen_random_uuid(),
    prospect_id uuid not null references public.growth_prospects(id) on delete cascade,
    contact_id uuid,
    channel text not null check (channel in ('email', 'phone', 'whatsapp', 'sms', 'other')),
    purpose text not null,
    consent_status text not null default 'unknown'
        check (consent_status in ('unknown', 'granted', 'withdrawn', 'expired')),
    legal_basis text,
    evidence_description text,
    evidence_url text,
    granted_at timestamptz,
    withdrawn_at timestamptz,
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    constraint growth_consent_contact_prospect_fk
        foreign key (contact_id, prospect_id)
        references public.growth_contacts (id, prospect_id)
        on delete set null (contact_id)
);

create index if not exists growth_consent_prospect_idx
    on public.growth_consent_records (prospect_id, channel, purpose, consent_status);


create table if not exists public.growth_suppression_list (
    id uuid primary key default gen_random_uuid(),
    channel text not null check (channel in ('email', 'phone', 'whatsapp', 'sms', 'other')),
    normalized_value text not null,
    reason text not null,
    source text,
    created_at timestamptz not null default now(),
    unique (channel, normalized_value)
);


create table if not exists public.growth_agent_runs (
    id uuid primary key default gen_random_uuid(),
    agent_type text not null,
    status text not null default 'queued'
        check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
    started_at timestamptz,
    finished_at timestamptz,
    prospects_found integer not null default 0,
    opportunities_found integer not null default 0,
    records_processed integer not null default 0,
    summary text,
    error_message text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists growth_agent_runs_status_idx
    on public.growth_agent_runs (status, created_at desc);


create table if not exists public.growth_jobs (
    id uuid primary key default gen_random_uuid(),
    job_type text not null,
    status text not null default 'queued'
        check (status in ('queued', 'processing', 'completed', 'failed', 'cancelled', 'unknown')),
    priority integer not null default 100,
    payload jsonb not null default '{}'::jsonb,
    idempotency_key text,
    attempts integer not null default 0 check (attempts >= 0),
    max_attempts integer not null default 5 check (max_attempts > 0),
    available_at timestamptz not null default now(),
    claim_token uuid,
    claimed_at timestamptz,
    last_error text,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists growth_jobs_idempotency_uidx
    on public.growth_jobs (idempotency_key)
    where idempotency_key is not null;

create index if not exists growth_jobs_queue_idx
    on public.growth_jobs (status, priority, available_at);



-- Maintain updated_at automatically on mutable Growth Engine records.
CREATE OR REPLACE FUNCTION public.set_growth_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_growth_updated_at()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS growth_prospects_set_updated_at
    ON public.growth_prospects;
CREATE TRIGGER growth_prospects_set_updated_at
    BEFORE UPDATE ON public.growth_prospects
    FOR EACH ROW EXECUTE FUNCTION public.set_growth_updated_at();

DROP TRIGGER IF EXISTS growth_contacts_set_updated_at
    ON public.growth_contacts;
CREATE TRIGGER growth_contacts_set_updated_at
    BEFORE UPDATE ON public.growth_contacts
    FOR EACH ROW EXECUTE FUNCTION public.set_growth_updated_at();

DROP TRIGGER IF EXISTS growth_opportunities_set_updated_at
    ON public.growth_opportunities;
CREATE TRIGGER growth_opportunities_set_updated_at
    BEFORE UPDATE ON public.growth_opportunities
    FOR EACH ROW EXECUTE FUNCTION public.set_growth_updated_at();

DROP TRIGGER IF EXISTS growth_jobs_set_updated_at
    ON public.growth_jobs;
CREATE TRIGGER growth_jobs_set_updated_at
    BEFORE UPDATE ON public.growth_jobs
    FOR EACH ROW EXECUTE FUNCTION public.set_growth_updated_at();


-- Atomically claim one available queued job.
-- Lower priority numbers are processed first.
CREATE OR REPLACE FUNCTION public.claim_growth_job()
RETURNS TABLE (
    job_id uuid,
    job_type text,
    payload jsonb,
    attempt_number integer,
    max_attempts integer,
    claim_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    RETURN QUERY
    WITH candidate AS (
        SELECT j.id
        FROM public.growth_jobs AS j
        WHERE j.status = 'queued'
          AND j.available_at <= pg_catalog.now()
          AND j.attempts < j.max_attempts
        ORDER BY j.priority ASC, j.available_at ASC, j.created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE public.growth_jobs AS j
    SET
        status = 'processing',
        attempts = j.attempts + 1,
        claim_token = pg_catalog.gen_random_uuid(),
        claimed_at = pg_catalog.now(),
        last_error = NULL
    FROM candidate AS c
    WHERE j.id = c.id
    RETURNING
        j.id,
        j.job_type,
        j.payload,
        j.attempts,
        j.max_attempts,
        j.claim_token;
END;
$function$;

-- Finalise a job only when the worker presents its current claim token.
CREATE OR REPLACE FUNCTION public.finish_growth_job(
    p_job_id uuid,
    p_claim_token uuid,
    p_result text,
    p_error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF p_result IS NULL
       OR p_result NOT IN ('completed', 'failed', 'unknown', 'cancelled') THEN
        RAISE EXCEPTION 'Invalid Growth job result: %', p_result;
    END IF;

    UPDATE public.growth_jobs AS j
    SET
        status = p_result,
        claim_token = NULL,
        claimed_at = NULL,
        completed_at = CASE
            WHEN p_result = 'completed' THEN pg_catalog.now()
            ELSE NULL
        END,
        last_error = CASE
            WHEN p_result = 'completed' THEN NULL
            ELSE NULLIF(pg_catalog.btrim(p_error), '')
        END
    WHERE j.id = p_job_id
      AND j.claim_token = p_claim_token
      AND j.status = 'processing';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Growth job not found or claim token is no longer valid';
    END IF;

    RETURN TRUE;
END;
$function$;

-- Conservatively mark abandoned processing jobs as unknown.
-- They are not automatically retried because their outcome may be uncertain.
CREATE OR REPLACE FUNCTION public.reconcile_stale_growth_jobs(
    p_stale_after interval DEFAULT interval '15 minutes'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    affected_count integer;
BEGIN
    IF p_stale_after IS NULL OR p_stale_after <= interval '0 seconds' THEN
        RAISE EXCEPTION 'Stale-job timeout must be greater than zero';
    END IF;

    UPDATE public.growth_jobs AS j
    SET
        status = 'unknown',
        claim_token = NULL,
        claimed_at = NULL,
        last_error = 'Worker claim expired; outcome requires reconciliation'
    WHERE j.status = 'processing'
      AND j.claimed_at < pg_catalog.now() - p_stale_after;

    GET DIAGNOSTICS affected_count = ROW_COUNT;
    RETURN affected_count;
END;
$function$;

-- Restrict queue operations to trusted server-side workers.
REVOKE ALL ON FUNCTION public.claim_growth_job()
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_growth_job(uuid, uuid, text, text)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_stale_growth_jobs(interval)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_growth_job()
    TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_growth_job(uuid, uuid, text, text)
    TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_stale_growth_jobs(interval)
    TO service_role;

-- Restrict all Growth Engine records to trusted server-side service-role access.
alter table public.growth_prospects enable row level security;
alter table public.growth_contacts enable row level security;
alter table public.growth_opportunities enable row level security;
alter table public.growth_evidence enable row level security;
alter table public.growth_activities enable row level security;
alter table public.growth_consent_records enable row level security;
alter table public.growth_suppression_list enable row level security;
alter table public.growth_agent_runs enable row level security;
alter table public.growth_jobs enable row level security;

revoke all on public.growth_prospects from anon, authenticated;
revoke all on public.growth_contacts from anon, authenticated;
revoke all on public.growth_opportunities from anon, authenticated;
revoke all on public.growth_evidence from anon, authenticated;
revoke all on public.growth_activities from anon, authenticated;
revoke all on public.growth_consent_records from anon, authenticated;
revoke all on public.growth_suppression_list from anon, authenticated;
revoke all on public.growth_agent_runs from anon, authenticated;
revoke all on public.growth_jobs from anon, authenticated;

grant all on public.growth_prospects to service_role;
grant all on public.growth_contacts to service_role;
grant all on public.growth_opportunities to service_role;
grant all on public.growth_evidence to service_role;
grant all on public.growth_activities to service_role;
grant all on public.growth_consent_records to service_role;
grant all on public.growth_suppression_list to service_role;
grant all on public.growth_agent_runs to service_role;
grant all on public.growth_jobs to service_role;
