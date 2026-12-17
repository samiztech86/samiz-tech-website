BEGIN;

CREATE OR REPLACE FUNCTION public.replace_operations_handover_request(
    p_project_id uuid,
    p_token_hash text,
    p_recipient_name text,
    p_recipient_email text,
    p_expires_at timestamptz,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_old_request public.operations_handover_requests%ROWTYPE;
    v_new_request_id uuid;
    v_now timestamptz := pg_catalog.now();
    v_ack_count integer;
    v_ack_status text;
BEGIN
    IF p_project_id IS NULL
       OR p_token_hash IS NULL
       OR p_token_hash !~ '^[a-f0-9]{64}$'
       OR p_recipient_name IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_recipient_name)) NOT BETWEEN 2 AND 160
       OR p_recipient_email IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_recipient_email)) NOT BETWEEN 5 AND 254
       OR p_recipient_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       OR p_actor_reference IS NULL
       OR pg_catalog.btrim(p_actor_reference) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) > 255 THEN
        RAISE EXCEPTION 'INVALID_REPLACEMENT_PARAMETERS';
    END IF;

    IF p_expires_at IS NULL
       OR p_expires_at <= v_now + interval '1 hour'
       OR p_expires_at > v_now + interval '30 days' THEN
        RAISE EXCEPTION 'INVALID_HANDOVER_EXPIRY';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF v_project.status <> 'handover_requested'
       OR v_project.commissioning_completed_at IS NULL THEN
        RAISE EXCEPTION 'PROJECT_NOT_AWAITING_HANDOVER';
    END IF;

    IF pg_catalog.lower(pg_catalog.btrim(v_project.client_name))
       <> pg_catalog.lower(pg_catalog.btrim(p_recipient_name)) THEN
        RAISE EXCEPTION 'RECIPIENT_NAME_MISMATCH';
    END IF;

    IF v_project.client_email IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(v_project.client_email))
           <> pg_catalog.lower(pg_catalog.btrim(p_recipient_email)) THEN
        RAISE EXCEPTION 'RECIPIENT_EMAIL_MISMATCH';
    END IF;

    SELECT *
    INTO v_old_request
    FROM public.operations_handover_requests
    WHERE project_id = p_project_id
      AND status = 'pending'
      AND revoked_at IS NULL
      AND expires_at > v_now
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACTIVE_HANDOVER_REQUEST_NOT_FOUND';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.operations_handover_requests
        WHERE project_id = p_project_id
          AND status = 'pending'
          AND revoked_at IS NULL
          AND expires_at > v_now
          AND id <> v_old_request.id
    ) THEN
        RAISE EXCEPTION 'MULTIPLE_ACTIVE_HANDOVER_REQUESTS';
    END IF;

    SELECT count(*)
    INTO v_ack_count
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage = 'handover'
      AND pg_catalog.lower(pg_catalog.btrim(item_description)) =
          pg_catalog.lower('Obtain client handover acknowledgement.');

    IF v_ack_count <> 1 THEN
        RAISE EXCEPTION 'CLIENT_ACKNOWLEDGEMENT_ITEM_MISSING_OR_DUPLICATED';
    END IF;

    SELECT status
    INTO v_ack_status
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage = 'handover'
      AND pg_catalog.lower(pg_catalog.btrim(item_description)) =
          pg_catalog.lower('Obtain client handover acknowledgement.');

    IF v_ack_status <> 'pending' THEN
        RAISE EXCEPTION 'CLIENT_ACKNOWLEDGEMENT_MUST_REMAIN_PENDING';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage IN ('installation', 'commissioning', 'handover')
          AND NOT (
              checklist_stage = 'handover'
              AND pg_catalog.lower(pg_catalog.btrim(item_description)) =
                  pg_catalog.lower('Obtain client handover acknowledgement.')
          )
          AND status NOT IN ('passed', 'not_applicable')
    ) THEN
        RAISE EXCEPTION 'CHECKLIST_ITEMS_INCOMPLETE';
    END IF;

    UPDATE public.operations_handover_requests
    SET status = 'revoked',
        revoked_at = v_now
    WHERE id = v_old_request.id;

    INSERT INTO public.operations_handover_requests (
        project_id,
        token_hash,
        status,
        recipient_name,
        recipient_email,
        expires_at,
        created_by
    )
    VALUES (
        p_project_id,
        p_token_hash,
        'pending',
        pg_catalog.btrim(p_recipient_name),
        pg_catalog.lower(pg_catalog.btrim(p_recipient_email)),
        p_expires_at,
        pg_catalog.btrim(p_actor_reference)
    )
    RETURNING id INTO v_new_request_id;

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
        'client_handover_invitation_replaced',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'The previous pending handover invitation was revoked and replaced.',
        pg_catalog.jsonb_build_object(
            'previous_request_id', v_old_request.id,
            'replacement_request_id', v_new_request_id,
            'recipient_email', pg_catalog.lower(pg_catalog.btrim(p_recipient_email)),
            'expires_at', p_expires_at
        )
    );

    RETURN pg_catalog.jsonb_build_object(
        'id', v_new_request_id,
        'project_id', p_project_id,
        'status', 'pending',
        'recipient_name', pg_catalog.btrim(p_recipient_name),
        'recipient_email', pg_catalog.lower(pg_catalog.btrim(p_recipient_email)),
        'expires_at', p_expires_at,
        'previous_request_id', v_old_request.id,
        'previous_request_status', 'revoked'
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_operations_handover_request(
    uuid, text, text, text, timestamptz, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.replace_operations_handover_request(
    uuid, text, text, text, timestamptz, text
) TO service_role;

COMMIT;