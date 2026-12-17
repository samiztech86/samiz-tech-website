-- Samiz Operations: controlled final handover closure.
-- Local migration file. Apply manually only after review and approval.

BEGIN;

CREATE OR REPLACE FUNCTION public.close_operations_project_handover(
    p_project_id uuid,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_request public.operations_handover_requests%ROWTYPE;
    v_signoff public.operations_signoffs%ROWTYPE;
    v_signoff_count bigint;
    v_ack_count bigint;
    v_ack_status text;
    v_ack_completed_by text;
    v_ack_completed_at timestamptz;
    v_stage_count bigint;
    v_closed_at timestamptz;
    v_updated jsonb;
BEGIN
    IF p_project_id IS NULL
       OR p_actor_reference IS NULL
       OR pg_catalog.btrim(p_actor_reference) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) > 255
    THEN
        RAISE EXCEPTION 'Invalid final closure parameters.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF v_project.status <> 'client_accepted'
       OR v_project.handed_over_at IS NOT NULL
    THEN
        RAISE EXCEPTION 'PROJECT_NOT_READY_FOR_FINAL_CLOSURE';
    END IF;

    SELECT pg_catalog.count(*)
    INTO v_signoff_count
    FROM public.operations_handover_requests r
    JOIN public.operations_signoffs s
      ON s.handover_request_id = r.id
     AND s.project_id = r.project_id
    WHERE r.project_id = p_project_id
      AND r.status = 'accepted'
      AND r.accepted_at IS NOT NULL
      AND r.revoked_at IS NULL
      AND r.accepted_at <= r.expires_at
      AND s.acceptance_confirmed = true
      AND s.signer_name IS NOT NULL
      AND pg_catalog.btrim(s.signer_name) <> ''
      AND s.signature_data_url IS NOT NULL
      AND pg_catalog.btrim(s.signature_data_url) <> ''
      AND s.signed_at IS NOT NULL
      AND s.signed_at = r.accepted_at
      AND r.recipient_email IS NOT NULL
      AND s.signer_email IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(s.signer_email))
          = pg_catalog.lower(pg_catalog.btrim(r.recipient_email));

    IF v_signoff_count <> 1 THEN
        RAISE EXCEPTION 'VALID_CLIENT_SIGNOFF_NOT_FOUND_OR_AMBIGUOUS';
    END IF;

    SELECT r.*
    INTO v_request
    FROM public.operations_handover_requests r
    JOIN public.operations_signoffs s
      ON s.handover_request_id = r.id
     AND s.project_id = r.project_id
    WHERE r.project_id = p_project_id
      AND r.status = 'accepted'
      AND r.accepted_at IS NOT NULL
      AND r.revoked_at IS NULL
      AND r.accepted_at <= r.expires_at
      AND s.acceptance_confirmed = true
      AND s.signer_name IS NOT NULL
      AND pg_catalog.btrim(s.signer_name) <> ''
      AND s.signature_data_url IS NOT NULL
      AND pg_catalog.btrim(s.signature_data_url) <> ''
      AND s.signed_at IS NOT NULL
      AND s.signed_at = r.accepted_at
      AND r.recipient_email IS NOT NULL
      AND s.signer_email IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(s.signer_email))
          = pg_catalog.lower(pg_catalog.btrim(r.recipient_email))
    FOR UPDATE OF r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'VALID_CLIENT_SIGNOFF_NOT_FOUND_OR_AMBIGUOUS';
    END IF;

    SELECT s.*
    INTO v_signoff
    FROM public.operations_signoffs s
    JOIN public.operations_handover_requests r
      ON r.id = s.handover_request_id
     AND r.project_id = s.project_id
    WHERE r.id = v_request.id
      AND r.project_id = p_project_id
      AND r.status = 'accepted'
      AND r.accepted_at IS NOT NULL
      AND r.revoked_at IS NULL
      AND r.accepted_at <= r.expires_at
      AND s.acceptance_confirmed = true
      AND s.signer_name IS NOT NULL
      AND pg_catalog.btrim(s.signer_name) <> ''
      AND s.signature_data_url IS NOT NULL
      AND pg_catalog.btrim(s.signature_data_url) <> ''
      AND s.signed_at IS NOT NULL
      AND s.signed_at = r.accepted_at
      AND r.recipient_email IS NOT NULL
      AND s.signer_email IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(s.signer_email))
          = pg_catalog.lower(pg_catalog.btrim(r.recipient_email));

    IF NOT FOUND THEN
        RAISE EXCEPTION 'VALID_CLIENT_SIGNOFF_NOT_FOUND_OR_AMBIGUOUS';
    END IF;

    -- Lock all existing checklist rows for the required stages
    -- before validating their completion state.
    PERFORM 1
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage IN ('installation', 'commissioning', 'handover')
    FOR UPDATE;

    SELECT pg_catalog.count(*)
    INTO v_ack_count
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage = 'handover'
      AND pg_catalog.lower(pg_catalog.btrim(item_description)) = pg_catalog.lower('Obtain client handover acknowledgement.');

    IF v_ack_count <> 1 THEN
        RAISE EXCEPTION 'MANDATORY_CLIENT_ACKNOWLEDGEMENT_MISSING_OR_AMBIGUOUS';
    END IF;

    SELECT status, completed_by, completed_at
    INTO v_ack_status, v_ack_completed_by, v_ack_completed_at
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage = 'handover'
      AND pg_catalog.lower(pg_catalog.btrim(item_description)) = pg_catalog.lower('Obtain client handover acknowledgement.')
    FOR UPDATE;

    IF v_ack_status <> 'passed'
       OR v_ack_completed_by IS NULL
       OR pg_catalog.lower(pg_catalog.btrim(v_ack_completed_by))
          <> pg_catalog.lower(pg_catalog.btrim(v_signoff.signer_name))
       OR v_ack_completed_at IS DISTINCT FROM v_signoff.signed_at
    THEN
        RAISE EXCEPTION 'CLIENT_ACKNOWLEDGEMENT_DOES_NOT_MATCH_SIGNOFF';
    END IF;

    SELECT pg_catalog.count(DISTINCT checklist_stage)
    INTO v_stage_count
    FROM public.operations_checklist_items
    WHERE project_id = p_project_id
      AND checklist_stage IN ('installation', 'commissioning', 'handover');

    IF v_stage_count <> 3 THEN
        RAISE EXCEPTION 'REQUIRED_CHECKLIST_STAGE_MISSING';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage IN ('installation', 'commissioning', 'handover')
          AND (
              status IS NULL
              OR status NOT IN ('passed', 'not_applicable')
          )
    ) THEN
        RAISE EXCEPTION 'CHECKLIST_ITEMS_INCOMPLETE';
    END IF;

    v_closed_at := pg_catalog.now();

    UPDATE public.operations_projects
    SET
        status = 'handed_over',
        handed_over_at = v_closed_at,
        updated_at = v_closed_at
    WHERE id = p_project_id
      AND status = 'client_accepted'
      AND handed_over_at IS NULL
    RETURNING pg_catalog.to_jsonb(operations_projects)
    INTO v_updated;

    IF v_updated IS NULL THEN
        RAISE EXCEPTION 'PROJECT_CLOSURE_UPDATE_FAILED';
    END IF;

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
        'project_handover_closed',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'Administrator completed final project handover closure after validating client acceptance and checklist requirements.',
        pg_catalog.jsonb_build_object(
            'previous_status', 'client_accepted',
            'new_status', 'handed_over',
            'handed_over_at', v_closed_at,
            'handover_request_id', v_request.id,
            'signoff_id', v_signoff.id,
            'client_signer', v_signoff.signer_name,
            'client_signed_at', v_signoff.signed_at,
            'checklist_stages_verified',
                pg_catalog.jsonb_build_array(
                    'installation',
                    'commissioning',
                    'handover'
                )
        )
    );

    RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.close_operations_project_handover(uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.close_operations_project_handover(uuid, text)
TO service_role;

COMMIT;