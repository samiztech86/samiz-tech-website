-- Samiz Growth Engine 2.0
-- Persistent discovery source registry and scan history
-- 22 December 2026

CREATE TABLE IF NOT EXISTS public.growth_discovery_sources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_key text NOT NULL UNIQUE,
    source_name text NOT NULL UNIQUE,
    source_url text NOT NULL,
    source_type text NOT NULL
        CHECK (source_type IN ('live_procurement', 'historical_intelligence')),
    adapter_key text NOT NULL UNIQUE,
    country_code text NOT NULL DEFAULT 'NG',
    regions text[] NOT NULL DEFAULT ARRAY['Nigeria']::text[],
    sector_coverage text[] NOT NULL DEFAULT ARRAY[]::text[],
    is_enabled boolean NOT NULL DEFAULT true,
    scan_interval_minutes integer NOT NULL DEFAULT 1440
        CHECK (scan_interval_minutes > 0),
    last_attempt_at timestamptz,
    last_success_at timestamptz,
    consecutive_failures integer NOT NULL DEFAULT 0,
    total_attempts bigint NOT NULL DEFAULT 0,
    total_successes bigint NOT NULL DEFAULT 0,
    total_failures bigint NOT NULL DEFAULT 0,
    total_records_fetched bigint NOT NULL DEFAULT 0,
    total_candidates_accepted bigint NOT NULL DEFAULT 0,
    last_error text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.growth_discovery_source_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id uuid NOT NULL
        REFERENCES public.growth_discovery_sources(id) ON DELETE RESTRICT,
    agent_run_id uuid
        REFERENCES public.growth_agent_runs(id) ON DELETE SET NULL,
    scan_status text NOT NULL
        CHECK (scan_status IN ('succeeded', 'failed')),
    started_at timestamptz NOT NULL,
    finished_at timestamptz NOT NULL,
    duration_ms integer NOT NULL DEFAULT 0
        CHECK (duration_ms >= 0),
    records_fetched integer NOT NULL DEFAULT 0
        CHECK (records_fetched >= 0),
    candidates_accepted integer NOT NULL DEFAULT 0
        CHECK (candidates_accepted >= 0),
    diagnostics jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_discovery_source_runs_time_check
        CHECK (finished_at >= started_at)
);

CREATE INDEX IF NOT EXISTS growth_discovery_sources_enabled_idx
    ON public.growth_discovery_sources (is_enabled, source_type);

CREATE INDEX IF NOT EXISTS growth_discovery_sources_health_idx
    ON public.growth_discovery_sources (consecutive_failures DESC, last_attempt_at DESC);

CREATE INDEX IF NOT EXISTS growth_discovery_source_runs_source_idx
    ON public.growth_discovery_source_runs (source_id, created_at DESC);

CREATE INDEX IF NOT EXISTS growth_discovery_source_runs_status_idx
    ON public.growth_discovery_source_runs (scan_status, created_at DESC);

CREATE INDEX IF NOT EXISTS growth_discovery_source_runs_agent_idx
    ON public.growth_discovery_source_runs (agent_run_id);

-- Seed the six existing worker adapters.
INSERT INTO public.growth_discovery_sources (
    source_key, source_name, source_url, source_type, adapter_key,
    regions, sector_coverage
)
VALUES
(
    'lagos_ppa',
    'Lagos Public Procurement Agency',
    'https://lagosppa.gov.ng/wp-json/wp/v2/posts',
    'live_procurement',
    'lagos',
    ARRAY['Lagos'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'infrastructure_public_projects']
),
(
    'ogun_eprocurement',
    'Ogun State eProcurement',
    'https://api.eprocurements.ogunstate.gov.ng/api/adverts',
    'live_procurement',
    'ogun',
    ARRAY['Ogun'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'property_construction','infrastructure_public_projects']
),
(
    'nipex',
    'NipeX',
    'https://nipexmain.nipex-ng.com/home/current-opportunities.php',
    'live_procurement',
    'nipex',
    ARRAY['Nigeria'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'infrastructure_public_projects']
),
(
    'benue_procurement',
    'Benue State Public Procurement Commission',
    'https://procurement.benuestate.gov.ng/all-tenders/',
    'live_procurement',
    'benue',
    ARRAY['Benue'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'property_construction','infrastructure_public_projects']
),
(
    'anambra_procurement',
    'Anambra State Bureau of Public Procurement',
    'https://eprocure.bpp.an.gov.ng/tenders.php',
    'live_procurement',
    'anambra',
    ARRAY['Anambra'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'property_construction','infrastructure_public_projects']
),
(
    'nocopo_ocds_2026',
    'NOCOPO / OCDS 2026 Historical Intelligence',
    'https://data.open-contracting.org/en/publication/64',
    'historical_intelligence',
    'ocp',
    ARRAY['Nigeria'],
    ARRAY['cables_electrical_materials','solar_ess_battery_storage',
          'generator_backup_power','electrical_engineering_installation',
          'property_construction','infrastructure_public_projects']
)
ON CONFLICT (source_key) DO UPDATE SET
    source_name = EXCLUDED.source_name,
    source_url = EXCLUDED.source_url,
    source_type = EXCLUDED.source_type,
    adapter_key = EXCLUDED.adapter_key,
    regions = EXCLUDED.regions,
    sector_coverage = EXCLUDED.sector_coverage,
    updated_at = now();

-- Record one source scan and update aggregate health atomically.
CREATE OR REPLACE FUNCTION public.record_growth_discovery_source_run(
    p_source_key text,
    p_agent_run_id uuid,
    p_scan_status text,
    p_started_at timestamptz,
    p_finished_at timestamptz,
    p_records_fetched integer DEFAULT 0,
    p_candidates_accepted integer DEFAULT 0,
    p_diagnostics jsonb DEFAULT '{}'::jsonb,
    p_error_message text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_source_id uuid;
    v_run_id uuid;
    v_duration_ms integer;
BEGIN
    IF p_scan_status NOT IN ('succeeded', 'failed') THEN
        RAISE EXCEPTION 'Invalid source scan status';
    END IF;

    IF p_started_at IS NULL OR p_finished_at IS NULL
       OR p_finished_at < p_started_at THEN
        RAISE EXCEPTION 'Invalid source scan timestamps';
    END IF;

    IF p_records_fetched < 0 OR p_candidates_accepted < 0 THEN
        RAISE EXCEPTION 'Source scan counts cannot be negative';
    END IF;

    IF p_scan_status = 'succeeded' AND p_error_message IS NOT NULL THEN
        RAISE EXCEPTION 'Successful source scan cannot have an error';
    END IF;

    SELECT s.id
    INTO v_source_id
    FROM public.growth_discovery_sources AS s
    WHERE s.source_key = p_source_key
    FOR UPDATE;

    IF v_source_id IS NULL THEN
        RAISE EXCEPTION 'Unknown discovery source: %', p_source_key;
    END IF;

    v_duration_ms := LEAST(
        2147483647,
        GREATEST(
            0,
            (EXTRACT(EPOCH FROM (p_finished_at - p_started_at)) * 1000)::bigint
        )
    );

    INSERT INTO public.growth_discovery_source_runs (
        source_id, agent_run_id, scan_status, started_at, finished_at,
        duration_ms, records_fetched, candidates_accepted,
        diagnostics, error_message
    )
    VALUES (
        v_source_id, p_agent_run_id, p_scan_status, p_started_at, p_finished_at,
        v_duration_ms, p_records_fetched, p_candidates_accepted,
        COALESCE(p_diagnostics, '{}'::jsonb), p_error_message
    )
    RETURNING id INTO v_run_id;

    UPDATE public.growth_discovery_sources
    SET
        last_attempt_at = p_finished_at,
        last_success_at = CASE
            WHEN p_scan_status = 'succeeded' THEN p_finished_at
            ELSE last_success_at
        END,
        consecutive_failures = CASE
            WHEN p_scan_status = 'succeeded' THEN 0
            ELSE consecutive_failures + 1
        END,
        total_attempts = total_attempts + 1,
        total_successes = total_successes
            + CASE WHEN p_scan_status = 'succeeded' THEN 1 ELSE 0 END,
        total_failures = total_failures
            + CASE WHEN p_scan_status = 'failed' THEN 1 ELSE 0 END,
        total_records_fetched = total_records_fetched
            + CASE WHEN p_scan_status = 'succeeded' THEN p_records_fetched ELSE 0 END,
        total_candidates_accepted = total_candidates_accepted
            + CASE WHEN p_scan_status = 'succeeded' THEN p_candidates_accepted ELSE 0 END,
        last_error = CASE
            WHEN p_scan_status = 'succeeded' THEN NULL
            ELSE LEFT(COALESCE(p_error_message, 'Source scan failed'), 2000)
        END,
        updated_at = now()
    WHERE id = v_source_id;

    RETURN v_run_id;
END;
$function$;

-- Protect both tables: server-side service role only.
ALTER TABLE public.growth_discovery_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_discovery_source_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.growth_discovery_sources FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.growth_discovery_source_runs FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.growth_discovery_sources TO service_role;
GRANT ALL ON public.growth_discovery_source_runs TO service_role;

REVOKE ALL ON FUNCTION public.record_growth_discovery_source_run(
    text, uuid, text, timestamptz, timestamptz, integer, integer, jsonb, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_growth_discovery_source_run(
    text, uuid, text, timestamptz, timestamptz, integer, integer, jsonb, text
) TO service_role;