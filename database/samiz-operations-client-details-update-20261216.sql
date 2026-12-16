-- Audited, concurrency-safe client details update.
-- Only client contact fields and project location may be changed.

CREATE OR REPLACE FUNCTION public.update_operations_project_client(
    p_project_id uuid,
    p_expected_updated_at timestamptz,
    p_client_name text,
    p_client_company text,
    p_client_email text,
    p_client_phone text,
    p_project_location text,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_previous jsonb;
    v_updated jsonb;
BEGIN
    IF p_project_id IS NULL
       OR p_expected_updated_at IS NULL
       OR p_client_name IS NULL
       OR p_client_phone IS NULL
       OR p_project_location IS NULL
       OR p_actor_reference IS NULL
       OR pg_catalog.btrim(p_actor_reference) = '' THEN
        RAISE EXCEPTION 'Required client update parameters are missing.';
    END IF;

    IF pg_catalog.char_length(pg_catalog.btrim(p_client_name)) NOT BETWEEN 2 AND 160
       OR pg_catalog.char_length(pg_catalog.btrim(p_client_phone)) NOT BETWEEN 7 AND 40
       OR pg_catalog.char_length(pg_catalog.btrim(p_project_location)) NOT BETWEEN 3 AND 300
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) > 255
       OR (p_client_company IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_client_company)) > 160)
       OR (p_client_email IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_client_email)) NOT BETWEEN 5 AND 254)
       OR (p_client_email IS NOT NULL AND pg_catalog.btrim(p_client_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN
        RAISE EXCEPTION 'CLIENT_DETAILS_INVALID';
    END IF;

    SELECT pg_catalog.to_jsonb(p)
    INTO v_previous
    FROM public.operations_projects AS p
    WHERE p.id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF (v_previous->>'updated_at')::timestamptz
       IS DISTINCT FROM p_expected_updated_at THEN
        RAISE EXCEPTION 'CLIENT_DETAILS_CONFLICT';
    END IF;

    IF v_previous->>'client_name' IS NOT DISTINCT FROM pg_catalog.btrim(p_client_name)
       AND v_previous->>'client_company' IS NOT DISTINCT FROM NULLIF(pg_catalog.btrim(COALESCE(p_client_company, '')), '')
       AND v_previous->>'client_email' IS NOT DISTINCT FROM NULLIF(pg_catalog.btrim(COALESCE(p_client_email, '')), '')
       AND v_previous->>'client_phone' IS NOT DISTINCT FROM pg_catalog.btrim(p_client_phone)
       AND v_previous->>'project_location' IS NOT DISTINCT FROM pg_catalog.btrim(p_project_location) THEN
        RAISE EXCEPTION 'CLIENT_DETAILS_UNCHANGED';
    END IF;

    UPDATE public.operations_projects AS p
    SET
        client_name = pg_catalog.btrim(p_client_name),
        client_company = NULLIF(pg_catalog.btrim(COALESCE(p_client_company, '')), ''),
        client_email = NULLIF(pg_catalog.btrim(COALESCE(p_client_email, '')), ''),
        client_phone = pg_catalog.btrim(p_client_phone),
        project_location = pg_catalog.btrim(p_project_location),
        updated_at = pg_catalog.now()
    WHERE p.id = p_project_id
    RETURNING pg_catalog.to_jsonb(p) INTO v_updated;

    INSERT INTO public.operations_audit_events (
        project_id,event_type,actor_type,actor_reference,description,metadata
    )
    VALUES (
        p_project_id,
        'project_client_details_updated',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'Project client contact details and location updated.',
        pg_catalog.jsonb_build_object(
            'previous', pg_catalog.jsonb_build_object(
                'client_name', v_previous->>'client_name',
                'client_company', v_previous->>'client_company',
                'client_email', v_previous->>'client_email',
                'client_phone', v_previous->>'client_phone',
                'project_location', v_previous->>'project_location'
            ),
            'new', pg_catalog.jsonb_build_object(
                'client_name', v_updated->>'client_name',
                'client_company', v_updated->>'client_company',
                'client_email', v_updated->>'client_email',
                'client_phone', v_updated->>'client_phone',
                'project_location', v_updated->>'project_location'
            )
        )
    );

    RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_operations_project_client(
    uuid, timestamptz, text, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_operations_project_client(
    uuid, timestamptz, text, text, text, text, text, text
) TO service_role;