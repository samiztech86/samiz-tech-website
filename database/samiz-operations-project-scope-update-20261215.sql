-- Audited, optimistic-concurrency-safe project scope update.
-- Only the project_scope field may be changed by this function.

CREATE OR REPLACE FUNCTION public.update_operations_project_scope(
    p_project_id uuid,
    p_expected_scope text,
    p_new_scope text,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_current_scope text;
    v_updated_project jsonb;
BEGIN
    IF p_project_id IS NULL
       OR p_expected_scope IS NULL
       OR p_new_scope IS NULL
       OR p_actor_reference IS NULL
       OR btrim(p_actor_reference) = '' THEN
        RAISE EXCEPTION 'Required project scope update parameters are missing.';
    END IF;

    IF char_length(btrim(p_expected_scope)) NOT BETWEEN 3 AND 5000
       OR char_length(btrim(p_new_scope)) NOT BETWEEN 3 AND 5000
       OR char_length(btrim(p_actor_reference)) > 255 THEN
        RAISE EXCEPTION 'Project scope update parameters are invalid.';
    END IF;

    SELECT p.project_scope
    INTO v_current_scope
    FROM public.operations_projects AS p
    WHERE p.id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF v_current_scope IS DISTINCT FROM p_expected_scope THEN
        RAISE EXCEPTION 'PROJECT_SCOPE_CONFLICT';
    END IF;

    IF v_current_scope = p_new_scope THEN
        RAISE EXCEPTION 'PROJECT_SCOPE_UNCHANGED';
    END IF;

    UPDATE public.operations_projects AS p
    SET
        project_scope = btrim(p_new_scope),
        updated_at = now()
    WHERE p.id = p_project_id
    RETURNING to_jsonb(p) INTO v_updated_project;

    INSERT INTO public.operations_audit_events (
        project_id,
        event_type,
        actor_type,
        actor_reference,
        description,
        metadata
    )
    VALUES (
        p_project_id,
        'project_scope_updated',
        'admin',
        btrim(p_actor_reference),
        'Project scope corrected by an authorised administrator.',
        jsonb_build_object(
            'previous_scope', v_current_scope,
            'new_scope', btrim(p_new_scope)
        )
    );

    RETURN v_updated_project;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_operations_project_scope(
    uuid, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_operations_project_scope(
    uuid, text, text, text
) TO service_role;