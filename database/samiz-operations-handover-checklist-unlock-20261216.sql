-- Samiz Operations: permit ordinary handover checklist updates
-- while protecting the mandatory client acknowledgement.
-- Existing validation, locking, audit logging and permissions are preserved.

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

    -- Only the mandatory client acknowledgement is protected.
    -- All other handover checklist items remain editable.
    IF v_previous.checklist_stage = 'handover'
       AND pg_catalog.lower(pg_catalog.btrim(v_previous.item_description))
           = 'obtain client handover acknowledgement.'
       AND v_project.status IN (
           'handover_requested',
           'client_accepted',
           'defects_outstanding',
           'handed_over'
       ) THEN
        RAISE EXCEPTION 'Client handover acknowledgement can only be completed through client acceptance.';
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
REVOKE ALL ON FUNCTION public.update_operations_project_checklist_item(
    uuid, uuid, text, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_operations_project_checklist_item(
    uuid, uuid, text, text, text, text
) TO service_role;