-- Samiz Operations: project lifecycle and secure handover request creation.
-- All mutations are atomic and restricted to service_role.

CREATE OR REPLACE FUNCTION public.transition_operations_project_status(
    p_project_id uuid,
    p_new_status text,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_updated jsonb;
    v_required_stage text;
BEGIN
    IF p_project_id IS NULL
       OR p_new_status IS NULL
       OR p_actor_reference IS NULL
       OR pg_catalog.btrim(p_actor_reference) = ''
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) > 255 THEN
        RAISE EXCEPTION 'Invalid lifecycle transition parameters.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROJECT_NOT_FOUND';
    END IF;

    IF NOT (
        (v_project.status = 'draft' AND p_new_status = 'active')
        OR
        (v_project.status = 'active' AND p_new_status = 'installation_completed')
        OR
        (v_project.status = 'installation_completed' AND p_new_status = 'commissioning_completed')
    ) THEN
        RAISE EXCEPTION 'INVALID_STATUS_TRANSITION';
    END IF;

    IF p_new_status = 'installation_completed' THEN
        v_required_stage := 'installation';
    ELSIF p_new_status = 'commissioning_completed' THEN
        v_required_stage := 'commissioning';
    ELSE
        v_required_stage := NULL;
    END IF;

    IF v_required_stage IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.operations_checklist_items
            WHERE project_id = p_project_id
              AND checklist_stage = v_required_stage
        ) THEN
            RAISE EXCEPTION 'CHECKLIST_STAGE_EMPTY';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.operations_checklist_items
            WHERE project_id = p_project_id
              AND checklist_stage = v_required_stage
              AND status NOT IN ('passed', 'not_applicable')
        ) THEN
            RAISE EXCEPTION 'CHECKLIST_ITEMS_INCOMPLETE';
        END IF;
    END IF;

    UPDATE public.operations_projects
    SET
        status = p_new_status,
        installation_completed_at = CASE
            WHEN p_new_status = 'installation_completed'
            THEN pg_catalog.now()
            ELSE installation_completed_at
        END,
        commissioning_completed_at = CASE
            WHEN p_new_status = 'commissioning_completed'
            THEN pg_catalog.now()
            ELSE commissioning_completed_at
        END,
        updated_at = pg_catalog.now()
    WHERE id = p_project_id
    RETURNING pg_catalog.to_jsonb(operations_projects)
    INTO v_updated;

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
        'project_status_changed',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'Project lifecycle status updated.',
        pg_catalog.jsonb_build_object(
            'previous_status', v_project.status,
            'new_status', p_new_status
        )
    );

    RETURN v_updated;
END;
$function$;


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
SET search_path = ''
AS $function$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_request_id uuid;
    v_created_at timestamptz := pg_catalog.now();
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

    IF EXISTS (
        SELECT 1 FROM public.operations_checklist_items
        WHERE project_id = p_project_id
          AND checklist_stage IN ('installation', 'commissioning', 'handover')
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


REVOKE ALL ON FUNCTION public.transition_operations_project_status(
    uuid, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.transition_operations_project_status(
    uuid, text, text
) TO service_role;


REVOKE ALL ON FUNCTION public.create_operations_handover_request(
    uuid, text, text, text, timestamptz, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_operations_handover_request(
    uuid, text, text, text, timestamptz, text
) TO service_role;
-- Recheck readiness and recipient email at the moment of client acceptance.
-- Existing token, expiry, signature, consent and audit protections are retained.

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
SET search_path = 'pg_catalog', 'public'
AS $function$
DECLARE
    v_request public.operations_handover_requests%ROWTYPE;
    v_project public.operations_projects%ROWTYPE;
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

    IF EXISTS (
        SELECT 1
        FROM public.operations_checklist_items
        WHERE project_id = v_request.project_id
          AND checklist_stage IN ('installation', 'commissioning', 'handover')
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
            'signoff_id', v_signoff_id
        )
    );

    RETURN QUERY
    SELECT v_signoff_id, v_request.project_id, v_signed_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_operations_handover(
    text, text, text, boolean, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.accept_operations_handover(
    text, text, text, boolean, text, text, text
) TO service_role;

-- ============================================================
-- 4. CHECKLIST LOCKING AND LIFECYCLE FREEZE
-- ============================================================

-- Bulk checklist creation: lock project before inserting any task.
CREATE OR REPLACE FUNCTION public.add_operations_project_checklist_batch(
    p_project_id uuid,
    p_checklist_items jsonb,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project public.operations_projects;
    v_item jsonb;
    v_record public.operations_checklist_items;
    v_results jsonb := '[]'::jsonb;
    v_stage text;
    v_description text;
    v_notes text;
    v_sort_order integer;
    v_count integer;
BEGIN
    IF p_project_id IS NULL THEN
        RAISE EXCEPTION 'Project ID is required.';
    END IF;

    IF p_actor_reference IS NULL
       OR pg_catalog.length(pg_catalog.btrim(p_actor_reference)) < 2 THEN
        RAISE EXCEPTION 'A valid administrator reference is required.';
    END IF;

    IF p_checklist_items IS NULL
       OR pg_catalog.jsonb_typeof(p_checklist_items) <> 'array' THEN
        RAISE EXCEPTION 'Checklist items must be supplied as an array.';
    END IF;

    v_count := pg_catalog.jsonb_array_length(p_checklist_items);

    IF v_count < 1 OR v_count > 100 THEN
        RAISE EXCEPTION 'Submit between 1 and 100 checklist items.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Project not found.';
    END IF;

    FOR v_item IN
        SELECT entries.value
        FROM pg_catalog.jsonb_array_elements(p_checklist_items) AS entries(value)
    LOOP
        IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION 'Each checklist item must be an object.';
        END IF;

        v_stage := pg_catalog.btrim(COALESCE(v_item ->> 'checklist_stage', ''));
        v_description := pg_catalog.btrim(COALESCE(v_item ->> 'item_description', ''));
        v_notes := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'notes', '')), '');

        IF v_stage NOT IN ('installation', 'commissioning', 'handover') THEN
            RAISE EXCEPTION 'Invalid checklist stage: %', v_stage;
        END IF;

        IF pg_catalog.length(v_description) < 3
           OR pg_catalog.length(v_description) > 1000 THEN
            RAISE EXCEPTION 'Checklist descriptions must contain 3 to 1000 characters.';
        END IF;

        IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 2000 THEN
            RAISE EXCEPTION 'Checklist remarks cannot exceed 2000 characters.';
        END IF;

        IF v_stage = 'installation'
           AND v_project.installation_completed_at IS NOT NULL THEN
            RAISE EXCEPTION 'Installation checklist is locked because installation has been completed.';
        END IF;

        IF v_stage = 'commissioning'
           AND v_project.commissioning_completed_at IS NOT NULL THEN
            RAISE EXCEPTION 'Commissioning checklist is locked because commissioning has been completed.';
        END IF;

        IF v_stage = 'handover'
           AND v_project.status IN (
               'handover_requested',
               'client_accepted',
               'defects_outstanding',
               'handed_over'
           ) THEN
            RAISE EXCEPTION 'Handover checklist is locked because handover has been initiated.';
        END IF;

        v_sort_order := COALESCE(NULLIF(v_item ->> 'sort_order', '')::integer, 0);

        INSERT INTO public.operations_checklist_items (
            project_id,
            checklist_stage,
            item_description,
            status,
            notes,
            sort_order
        )
        VALUES (
            p_project_id,
            v_stage,
            v_description,
            'pending',
            v_notes,
            v_sort_order
        )
        RETURNING * INTO v_record;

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
            'checklist_item_created',
            'admin',
            pg_catalog.btrim(p_actor_reference),
            'Checklist item added: ' || v_description,
            pg_catalog.jsonb_build_object(
                'checklist_item_id', v_record.id,
                'checklist_stage', v_stage,
                'item_description', v_description,
                'status', 'pending'
            )
        );

        v_results := v_results || pg_catalog.jsonb_build_array(
            pg_catalog.to_jsonb(v_record)
        );
    END LOOP;

    RETURN v_results;
END;
$function$;


-- Checklist updates: lock project first, then the checklist item.
CREATE OR REPLACE FUNCTION public.update_operations_project_checklist_item(
    p_project_id uuid,
    p_checklist_item_id uuid,
    p_status text,
    p_completed_by text,
    p_notes text,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project public.operations_projects;
    v_record public.operations_checklist_items;
    v_previous public.operations_checklist_items;
    v_technician text;
    v_notes text;
BEGIN
    IF p_project_id IS NULL OR p_checklist_item_id IS NULL THEN
        RAISE EXCEPTION 'Project and checklist item IDs are required.';
    END IF;

    IF p_status IS NULL
       OR p_status NOT IN ('pending', 'passed', 'failed', 'not_applicable') THEN
        RAISE EXCEPTION 'Invalid checklist status.';
    END IF;

    IF p_actor_reference IS NULL
       OR pg_catalog.length(pg_catalog.btrim(p_actor_reference)) < 2 THEN
        RAISE EXCEPTION 'A valid administrator reference is required.';
    END IF;

    v_technician := NULLIF(pg_catalog.btrim(COALESCE(p_completed_by, '')), '');
    v_notes := NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '');

    IF p_status <> 'pending' AND v_technician IS NULL THEN
        RAISE EXCEPTION 'Enter the name of the technician who performed the check.';
    END IF;

    IF v_technician IS NOT NULL AND pg_catalog.length(v_technician) > 180 THEN
        RAISE EXCEPTION 'Technician name cannot exceed 180 characters.';
    END IF;

    IF v_notes IS NOT NULL AND pg_catalog.length(v_notes) > 2000 THEN
        RAISE EXCEPTION 'Checklist remarks cannot exceed 2000 characters.';
    END IF;

    SELECT *
    INTO v_project
    FROM public.operations_projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Project not found.';
    END IF;

    SELECT *
    INTO v_previous
    FROM public.operations_checklist_items
    WHERE id = p_checklist_item_id
      AND project_id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Checklist item not found for this project.';
    END IF;

    IF v_previous.checklist_stage = 'installation'
       AND v_project.installation_completed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Installation checklist is locked because installation has been completed.';
    END IF;

    IF v_previous.checklist_stage = 'commissioning'
       AND v_project.commissioning_completed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Commissioning checklist is locked because commissioning has been completed.';
    END IF;

    IF v_previous.checklist_stage = 'handover'
       AND v_project.status IN (
           'handover_requested',
           'client_accepted',
           'defects_outstanding',
           'handed_over'
       ) THEN
        RAISE EXCEPTION 'Handover checklist is locked because handover has been initiated.';
    END IF;

    UPDATE public.operations_checklist_items
    SET
        status = p_status,
        completed_by = CASE
            WHEN p_status = 'pending' THEN NULL
            ELSE v_technician
        END,
        completed_at = CASE
            WHEN p_status = 'pending' THEN NULL
            ELSE pg_catalog.now()
        END,
        notes = v_notes
    WHERE id = p_checklist_item_id
      AND project_id = p_project_id
    RETURNING * INTO v_record;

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
        'checklist_item_updated',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'Checklist item updated: ' || v_record.item_description,
        pg_catalog.jsonb_build_object(
            'checklist_item_id', v_record.id,
            'checklist_stage', v_record.checklist_stage,
            'previous_status', v_previous.status,
            'new_status', v_record.status,
            'completed_by', v_record.completed_by,
            'completed_at', v_record.completed_at
        )
    );

    RETURN pg_catalog.to_jsonb(v_record);
END;
$function$;


-- Preserve service_role-only execution.
REVOKE ALL ON FUNCTION public.add_operations_project_checklist_batch(
    uuid, jsonb, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.add_operations_project_checklist_batch(
    uuid, jsonb, text
) TO service_role;

REVOKE ALL ON FUNCTION public.update_operations_project_checklist_item(
    uuid, uuid, text, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_operations_project_checklist_item(
    uuid, uuid, text, text, text, text
) TO service_role;
