-- Keep the generic worker away from Market Discovery jobs.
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
          AND j.job_type <> 'market_discovery'
          AND j.available_at <= pg_catalog.now()
          AND j.attempts < j.max_attempts
        ORDER BY j.priority ASC, j.available_at ASC, j.created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE public.growth_jobs AS j
    SET status = 'processing',
        attempts = j.attempts + 1,
        claim_token = pg_catalog.gen_random_uuid(),
        claimed_at = pg_catalog.now(),
        last_error = NULL
    FROM candidate AS c
    WHERE j.id = c.id
    RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts, j.claim_token;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_growth_job()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_growth_job()
    TO service_role;

-- Claim only the requested discovery type and geographic scope.
CREATE OR REPLACE FUNCTION public.claim_growth_job(
    p_job_type text,
    p_scope text
)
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
    IF p_job_type IS NULL OR pg_catalog.btrim(p_job_type) = ''
       OR p_scope IS NULL OR pg_catalog.btrim(p_scope) = '' THEN
        RAISE EXCEPTION 'A job type and scope are required';
    END IF;

    RETURN QUERY
    WITH candidate AS (
        SELECT j.id
        FROM public.growth_jobs AS j
        WHERE j.status = 'queued'
          AND j.job_type = p_job_type
          AND j.payload ->> 'scope' = p_scope
          AND j.available_at <= pg_catalog.now()
          AND j.attempts < j.max_attempts
        ORDER BY j.priority ASC, j.available_at ASC, j.created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE public.growth_jobs AS j
    SET status = 'processing',
        attempts = j.attempts + 1,
        claim_token = pg_catalog.gen_random_uuid(),
        claimed_at = pg_catalog.now(),
        last_error = NULL
    FROM candidate AS c
    WHERE j.id = c.id
    RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts, j.claim_token;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_growth_job(text, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_growth_job(text, text)
    TO service_role;