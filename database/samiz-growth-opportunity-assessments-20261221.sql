-- Samiz Growth Engine: AI opportunity qualification assessments
-- Human-approved discovery candidates only.

create table if not exists public.growth_opportunity_assessments (
    id uuid primary key default gen_random_uuid(),

    candidate_id uuid not null
        references public.growth_discovery_candidates(id) on delete restrict,

    job_id uuid references public.growth_jobs(id) on delete set null,
    agent_run_id uuid references public.growth_agent_runs(id) on delete set null,

    status text not null default 'queued'
        check (status in ('queued', 'running', 'completed', 'failed')),

    qualification_score integer
        check (qualification_score between 0 and 100),

    recommendation text
        check (recommendation in (
            'pursue',
            'monitor',
            'do_not_pursue',
            'manual_review'
        )),

    assessment jsonb not null default '{}'::jsonb,
    model text,
    prompt_version text,

    error_message text,
    assessed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists growth_opportunity_assessments_candidate_idx
    on public.growth_opportunity_assessments(candidate_id, created_at desc);

create index if not exists growth_opportunity_assessments_status_idx
    on public.growth_opportunity_assessments(status, created_at);

create unique index if not exists growth_opportunity_assessments_job_uidx
    on public.growth_opportunity_assessments(job_id)
    where job_id is not null;

alter table public.growth_opportunity_assessments enable row level security;

revoke all on public.growth_opportunity_assessments
    from anon, authenticated;

grant all on public.growth_opportunity_assessments
    to service_role;