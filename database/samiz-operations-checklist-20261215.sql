BEGIN;

-- ============================================================
-- 1. BULK CHECKLIST ITEM CREATION
-- ============================================================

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

    IF NOT EXISTS (
        SELECT 1
        FROM public.operations_projects
        WHERE id = p_project_id
    ) THEN
        RAISE EXCEPTION 'Project not found.';
    END IF;

    FOR v_item IN
        SELECT value
        FROM pg_catalog.jsonb_array_elements(p_checklist_items)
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


-- ============================================================
-- 2. CHECKLIST ITEM STATUS AND REMARKS UPDATE
-- ============================================================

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
    INTO v_previous
    FROM public.operations_checklist_items
    WHERE id = p_checklist_item_id
      AND project_id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Checklist item not found for this project.';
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


-- ============================================================
-- 3. RESTRICT EXECUTION TO SERVICE ROLE
-- ============================================================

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

COMMIT;