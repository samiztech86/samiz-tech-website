-- ============================================================
-- Samiz Operations: Client Handover Acceptance Correction
-- Date: 2026-12-16
--
-- Purpose:
-- 1. Correct premature administrator completion of the client
--    acknowledgement checklist item.
-- 2. Allow handover requests while client acknowledgement is
--    pending.
-- 3. Complete acknowledgement only upon actual client sign-off.
-- 4. Record the correction and client acceptance in the audit log.
--
-- Project: SMT-OPS-2026-001
-- Project ID: 46a22642-4813-47ca-9910-09ebda41130c
-- Acknowledgement ID: 473c13bf-54f6-45d0-99d9-f132909c406f
--
-- This migration must be reviewed before manual execution.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Validate and correct the existing acknowledgement record.
-- ------------------------------------------------------------

DO $migration$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_ack public.operations_checklist_items%ROWTYPE;
    v_ack_count integer;
    v_pending_request_count integer;
BEGIN
    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = '46a22642-4813-47ca-9910-09ebda41130c'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Expected Operations project was not found.';
    END IF;

    IF v_project.status <> 'handover_requested' THEN
        RAISE EXCEPTION
            'Project status changed. Expected handover_requested, found %.',
            v_project.status;
    END IF;

    SELECT count(*)
    INTO v_ack_count
    FROM public.operations_checklist_items
    WHERE project_id = v_project.id
      AND checklist_stage = 'handover'
      AND lower(trim(item_description)) =
          lower('Obtain client handover acknowledgement.');

    IF v_ack_count <> 1 THEN
        RAISE EXCEPTION
            'Expected exactly one client acknowledgement item; found %.',
            v_ack_count;
    END IF;

    SELECT *
    INTO v_ack
    FROM public.operations_checklist_items
    WHERE id = '473c13bf-54f6-45d0-99d9-f132909c406f'
      AND project_id = v_project.id
      AND checklist_stage = 'handover'
      AND lower(trim(item_description)) =
          lower('Obtain client handover acknowledgement.')
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The verified client acknowledgement record does not match.';
    END IF;

    IF v_ack.status <> 'passed'
       OR v_ack.completed_by IS DISTINCT FROM 'sam'
       OR v_ack.completed_at IS NULL THEN
        RAISE EXCEPTION
            'Acknowledgement state has changed since validation. Review before proceeding.';
    END IF;

    SELECT count(*)
    INTO v_pending_request_count
    FROM public.operations_handover_requests
    WHERE project_id = v_project.id
      AND status = 'pending'
      AND revoked_at IS NULL
      AND expires_at > now();

    IF v_pending_request_count <> 1 THEN
        RAISE EXCEPTION
            'Expected exactly one active pending handover request; found %.',
            v_pending_request_count;
    END IF;

    UPDATE public.operations_checklist_items
    SET
        status = 'pending',
        completed_by = NULL,
        completed_at = NULL
    WHERE id = v_ack.id
      AND status = 'passed';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Could not safely reset the premature acknowledgement.';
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
        v_project.id,
        'client_acknowledgement_corrected',
        'system',
        'operations_handover_acceptance_fix_20261216',
        'Premature administrator completion of the client acknowledgement was corrected. Awaiting actual client acceptance.',
        jsonb_build_object(
            'checklist_item_id', v_ack.id,
            'previous_status', v_ack.status,
            'previous_completed_by', v_ack.completed_by,
            'previous_completed_at', v_ack.completed_at,
            'new_status', 'pending'
        )
    );
END;
$migration$;


-- ------------------------------------------------------------
-- 2. Replace handover request creation RPC.
--    Client acknowledgement must exist and remain pending.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_operations_handover_request(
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
    v_request_id uuid;
    v_created_at timestamptz := pg_catalog.now();
    v_ack_count integer;
    v_ack_status text;
BEGIN
    IF p_project_id IS NULL
       OR p_token_hash IS NULL
       OR p_token_hash !~ '^[a-f0-9]{64}$'
       OR p_recipient_name IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_recipient_name)) NOT BETWEEN 2 AND 160
       OR p_actor_reference IS NULL
       OR pg_catalog.btrim(p_actor_reference) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) > 255 THEN
        RAISE EXCEPTION 'Invalid handover request parameters.';
    END IF;

    IF p_recipient_email IS NOT NULL
       AND (
           pg_catalog.char_length(pg_catalog.btrim(p_recipient_email)) NOT BETWEEN 5 AND 254
           OR p_recipient_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       ) THEN
        RAISE EXCEPTION 'Invalid recipient email.';
    END IF;

    IF p_expires_at IS NULL
       OR p_expires_at <= v_created_at + interval '1 hour'
       OR p_expires_at > v_created_at + interval '30 days' THEN
        RAISE EXCEPTION 'Handover expiry must be between one hour and 30 days.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF v_project.status <> 'commissioning_completed'
       OR v_project.commissioning_completed_at IS NULL THEN
        RAISE EXCEPTION 'PROJECT_NOT_READY_FOR_HANDOVER';
    END IF;

    IF pg_catalog.lower(pg_catalog.btrim(v_project.client_name))
       <> pg_catalog.lower(pg_catalog.btrim(p_recipient_name)) THEN
        RAISE EXCEPTION 'RECIPIENT_NAME_MISMATCH';
    END IF;

    IF v_project.client_email IS NOT NULL
       AND (
           p_recipient_email IS NULL
           OR pg_catalog.lower(pg_catalog.btrim(v_project.client_email))
              <> pg_catalog.lower(pg_catalog.btrim(p_recipient_email))
       ) THEN
        RAISE EXCEPTION 'RECIPIENT_EMAIL_MISMATCH';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage = 'installation'
    ) OR NOT EXISTS (
        SELECT 1 FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage = 'commissioning'
    ) OR NOT EXISTS (
        SELECT 1 FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage = 'handover'
    ) THEN
        RAISE EXCEPTION 'REQUIRED_CHECKLIST_STAGE_EMPTY';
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
        SELECT 1 FROM public.operations_checklist_items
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

    IF EXISTS (
        SELECT 1 FROM public.operations_handover_requests
        WHERE project_id = p_project_id
          AND status = 'pending'
          AND revoked_at IS NULL
          AND expires_at > v_created_at
    ) THEN
        RAISE EXCEPTION 'PENDING_HANDOVER_REQUEST_EXISTS';
    END IF;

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
        NULLIF(pg_catalog.btrim(p_recipient_email), ''),
        p_expires_at,
        pg_catalog.btrim(p_actor_reference)
    )
    RETURNING id INTO v_request_id;

    UPDATE public.operations_projects
    SET
        status = 'handover_requested',
        updated_at = v_created_at
    WHERE id = p_project_id;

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
        'client_handover_requested',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'A secure client handover request was created.',
        pg_catalog.jsonb_build_object(
            'handover_request_id', v_request_id,
            'recipient_name', pg_catalog.btrim(p_recipient_name),
            'recipient_email', NULLIF(pg_catalog.btrim(p_recipient_email), ''),
            'expires_at', p_expires_at
        )
    );

    RETURN pg_catalog.jsonb_build_object(
        'id', v_request_id,
        'project_id', p_project_id,
        'status', 'pending',
        'recipient_name', pg_catalog.btrim(p_recipient_name),
        'recipient_email', NULLIF(pg_catalog.btrim(p_recipient_email), ''),
        'expires_at', p_expires_at,
        'created_at', v_created_at
    );
END;
$function$;


-- ------------------------------------------------------------
-- 3. Replace client acceptance RPC.
--    Actual client acceptance completes the acknowledgement.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accept_operations_handover(
    p_token_hash text,
    p_signer_name text,
    p_signer_email text,
    p_acceptance_confirmed boolean,
    p_signature_data_url text,
    p_client_observations text,
    p_user_agent text
)
RETURNS TABLE(
    result_signoff_id uuid,
    result_project_id uuid,
    result_signed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_request public.operations_handover_requests%ROWTYPE;
    v_project public.operations_projects%ROWTYPE;
    v_ack public.operations_checklist_items%ROWTYPE;
    v_ack_count integer;
    v_signoff_id uuid;
    v_signed_at timestamptz := now();
BEGIN
    IF p_token_hash IS NULL
       OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
        RAISE EXCEPTION 'Invalid handover token.';
    END IF;

    IF p_signer_name IS NULL
       OR length(trim(p_signer_name)) < 2
       OR length(p_signer_name) > 150 THEN
        RAISE EXCEPTION 'A valid signer name is required.';
    END IF;

    IF p_acceptance_confirmed IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Client acceptance must be confirmed.';
    END IF;

    IF p_signature_data_url IS NULL
       OR p_signature_data_url !~ '^data:image/png;base64,'
       OR length(p_signature_data_url) < 100
       OR length(p_signature_data_url) > 150000 THEN
        RAISE EXCEPTION 'Invalid signature data.';
    END IF;

    IF p_signer_email IS NOT NULL
       AND length(trim(p_signer_email)) > 254 THEN
        RAISE EXCEPTION 'Invalid signer email.';
    END IF;

    IF p_client_observations IS NOT NULL
       AND length(trim(p_client_observations)) > 5000 THEN
        RAISE EXCEPTION 'Client observations are too long.';
    END IF;

    SELECT *
    INTO v_request
    FROM public.operations_handover_requests
    WHERE token_hash = p_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Handover request not found.';
    END IF;

    IF v_request.status <> 'pending'
       OR v_request.revoked_at IS NOT NULL
       OR v_request.expires_at <= v_signed_at THEN
        RAISE EXCEPTION 'Handover link is expired, revoked or already used.';
    END IF;

    IF lower(trim(v_request.recipient_name))
       <> lower(trim(p_signer_name)) THEN
        RAISE EXCEPTION 'Signer name does not match the intended recipient.';
    END IF;

    IF v_request.recipient_email IS NOT NULL
       AND (
           p_signer_email IS NULL
           OR lower(trim(v_request.recipient_email))
              <> lower(trim(p_signer_email))
       ) THEN
        RAISE EXCEPTION 'Signer email does not match the intended recipient.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = v_request.project_id
    FOR UPDATE;

    IF NOT FOUND OR v_project.status <> 'handover_requested' THEN
        RAISE EXCEPTION 'Project is not ready for client acceptance.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = v_request.project_id
          AND checklist_stage = 'installation'
    ) OR NOT EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = v_request.project_id
          AND checklist_stage = 'commissioning'
    ) OR NOT EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = v_request.project_id
          AND checklist_stage = 'handover'
    ) THEN
        RAISE EXCEPTION 'Required handover checklist stage is empty.';
    END IF;

    SELECT count(*)
    INTO v_ack_count
    FROM public.operations_checklist_items
    WHERE project_id = v_request.project_id
      AND checklist_stage = 'handover'
      AND lower(trim(item_description)) =
          lower('Obtain client handover acknowledgement.');

    IF v_ack_count <> 1 THEN
        RAISE EXCEPTION
            'Exactly one client acknowledgement checklist item is required.';
    END IF;

    SELECT *
    INTO v_ack
    FROM public.operations_checklist_items
    WHERE project_id = v_request.project_id
      AND checklist_stage = 'handover'
      AND lower(trim(item_description)) =
          lower('Obtain client handover acknowledgement.')
    FOR UPDATE;

    IF NOT FOUND OR v_ack.status <> 'pending' THEN
        RAISE EXCEPTION
            'Client acknowledgement must be pending before acceptance.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = v_request.project_id
          AND checklist_stage IN ('installation', 'commissioning', 'handover')
          AND NOT (
              checklist_stage = 'handover'
              AND lower(trim(item_description)) =
                  lower('Obtain client handover acknowledgement.')
          )
          AND status NOT IN ('passed', 'not_applicable')
    ) THEN
        RAISE EXCEPTION 'Checklist items are incomplete.';
    END IF;

    UPDATE public.operations_handover_requests
    SET
        status = 'accepted',
        accepted_at = v_signed_at
    WHERE id = v_request.id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Handover request is no longer pending.';
    END IF;

    INSERT INTO public.operations_signoffs (
        project_id,
        handover_request_id,
        signer_name,
        signer_email,
        acceptance_confirmed,
        signature_data_url,
        client_observations,
        signed_at,
        user_agent
    )
    VALUES (
        v_request.project_id,
        v_request.id,
        trim(p_signer_name),
        nullif(trim(p_signer_email), ''),
        true,
        p_signature_data_url,
        nullif(trim(p_client_observations), ''),
        v_signed_at,
        left(p_user_agent, 1000)
    )
    RETURNING id INTO v_signoff_id;

    UPDATE public.operations_checklist_items
    SET
        status = 'passed',
        completed_by = trim(p_signer_name),
        completed_at = v_signed_at
    WHERE id = v_ack.id
      AND project_id = v_request.project_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Could not complete the client acknowledgement checklist item.';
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
        v_request.project_id,
        'checklist_item_updated',
        'client',
        trim(p_signer_name),
        'Client completed the formal handover acknowledgement.',
        jsonb_build_object(
            'checklist_item_id', v_ack.id,
            'previous_status', v_ack.status,
            'new_status', 'passed',
            'completed_by', trim(p_signer_name),
            'completed_at', v_signed_at,
            'handover_request_id', v_request.id,
            'signoff_id', v_signoff_id
        )
    );

    UPDATE public.operations_projects
    SET
        status = 'client_accepted',
        updated_at = v_signed_at
    WHERE id = v_request.project_id;

    INSERT INTO public.operations_audit_events (
        project_id,
        event_type,
        actor_type,
        actor_reference,
        description,
        metadata
    )
    VALUES (
        v_request.project_id,
        'client_handover_accepted',
        'client',
        trim(p_signer_name),
        'Client accepted the project handover.',
        jsonb_build_object(
            'handover_request_id', v_request.id,
            'signoff_id', v_signoff_id,
            'acknowledgement_checklist_item_id', v_ack.id
        )
    );

    RETURN QUERY
    SELECT v_signoff_id, v_request.project_id, v_signed_at;
END;
$function$;


-- ------------------------------------------------------------
-- 4. Reassert service-role-only function execution permissions.
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION
    public.create_operations_handover_request(
        uuid, text, text, text, timestamptz, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.create_operations_handover_request(
        uuid, text, text, text, timestamptz, text
    )
TO service_role;

REVOKE ALL ON FUNCTION
    public.accept_operations_handover(
        text, text, text, boolean, text, text, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.accept_operations_handover(
        text, text, text, boolean, text, text, text
    )
TO service_role;

COMMIT;

-- ============================================================
-- End of migration.
-- ============================================================