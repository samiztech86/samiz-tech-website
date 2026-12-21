-- Samiz Growth Engine: persistent discovery candidates
-- Apply manually in Supabase only after reviewing this migration.

create table if not exists public.growth_discovery_candidates (
    id uuid primary key default gen_random_uuid(),
    source_name text not null,
    source_id text not null,
    run_id uuid not null references public.growth_agent_runs(id) on delete restrict,
    title text not null,
    source_url text not null,
    published_at timestamptz,
    relevance_score integer not null default 0,
    matched_terms jsonb not null default '[]'::jsonb,
    closing_date text,
    closing_status text not null
        check (closing_status in ('open', 'expired', 'manual_review')),
    excerpt text not null default '',
    candidate_data jsonb not null default '{}'::jsonb,
    review_status text not null default 'pending'
        check (review_status in ('pending', 'approved', 'rejected', 'converted')),
    review_note text,
    reviewed_by text,
    reviewed_at timestamptz,
    prospect_id uuid references public.growth_prospects(id) on delete set null,
    opportunity_id uuid,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint growth_discovery_candidates_source_uidx
        unique (source_name, source_id),

    constraint growth_discovery_candidates_opportunity_prospect_fk
        foreign key (opportunity_id, prospect_id)
        references public.growth_opportunities (id, prospect_id)
        on delete set null (opportunity_id)
);

create index if not exists growth_discovery_candidates_review_idx
    on public.growth_discovery_candidates (review_status, relevance_score desc, last_seen_at desc);

create index if not exists growth_discovery_candidates_run_idx
    on public.growth_discovery_candidates (run_id, last_seen_at desc);

create index if not exists growth_discovery_candidates_deadline_idx
    on public.growth_discovery_candidates (closing_status, closing_date);

create or replace function public.set_growth_discovery_candidate_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    new.updated_at := pg_catalog.now();
    return new;
end;
$function$;

revoke all on function public.set_growth_discovery_candidate_updated_at()
    from public, anon, authenticated;

drop trigger if exists growth_discovery_candidates_set_updated_at
    on public.growth_discovery_candidates;

create trigger growth_discovery_candidates_set_updated_at
before update on public.growth_discovery_candidates
for each row execute function public.set_growth_discovery_candidate_updated_at();

alter table public.growth_discovery_candidates enable row level security;

revoke all on public.growth_discovery_candidates from anon, authenticated;
grant all on public.growth_discovery_candidates to service_role;
