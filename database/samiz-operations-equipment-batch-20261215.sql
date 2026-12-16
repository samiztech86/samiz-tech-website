BEGIN;

CREATE OR REPLACE FUNCTION public.add_operations_project_equipment_batch(
    p_project_id uuid,
    p_equipment_items jsonb,
    p_actor_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_item jsonb;
    v_equipment public.operations_project_equipment;
    v_results jsonb := '[]'::jsonb;
    v_count integer := 0;
    v_quantity numeric;
    v_category text;
    v_name text;
    v_start date;
    v_end date;
BEGIN
    IF p_actor_reference IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) = 0 THEN
        RAISE EXCEPTION 'A valid administrator reference is required.';
    END IF;

    IF p_equipment_items IS NULL
       OR pg_catalog.jsonb_typeof(p_equipment_items) <> 'array' THEN
        RAISE EXCEPTION 'Equipment items must be supplied as an array.';
    END IF;

    v_count := pg_catalog.jsonb_array_length(p_equipment_items);

    IF v_count < 1 OR v_count > 100 THEN
        RAISE EXCEPTION 'Submit between 1 and 100 equipment records per batch.';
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
        FROM pg_catalog.jsonb_array_elements(p_equipment_items)
    LOOP
        IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION 'Each equipment item must be an object.';
        END IF;

        v_category := NULLIF(
            pg_catalog.btrim(v_item ->> 'equipment_category'), ''
        );

        v_name := NULLIF(
            pg_catalog.btrim(v_item ->> 'equipment_name'), ''
        );

        IF v_category IS NULL
           OR pg_catalog.char_length(v_category) NOT BETWEEN 2 AND 100 THEN
            RAISE EXCEPTION 'Every item requires a valid equipment category.';
        END IF;

        IF v_name IS NULL
           OR pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 180 THEN
            RAISE EXCEPTION 'Every item requires a valid equipment name.';
        END IF;

        BEGIN
            v_quantity := COALESCE(
                NULLIF(v_item ->> 'quantity', '')::numeric,
                1
            );
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'An equipment item has an invalid quantity.';
        END;

        IF v_quantity <= 0 OR v_quantity > 1000000 THEN
            RAISE EXCEPTION 'Equipment quantities must be positive and within the allowed limit.';
        END IF;

        BEGIN
            v_start := NULLIF(v_item ->> 'warranty_start_date', '')::date;
            v_end := NULLIF(v_item ->> 'warranty_end_date', '')::date;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'An equipment item has an invalid warranty date.';
        END;

        IF v_start IS NOT NULL AND v_end IS NOT NULL AND v_end < v_start THEN
            RAISE EXCEPTION 'A warranty end date cannot precede its start date.';
        END IF;

        INSERT INTO public.operations_project_equipment (
            project_id,
            equipment_category,
            equipment_name,
            manufacturer,
            model,
            serial_number,
            quantity,
            capacity_rating,
            installation_location,
            warranty_start_date,
            warranty_end_date,
            notes
        )
        VALUES (
            p_project_id,
            v_category,
            v_name,
            NULLIF(pg_catalog.btrim(v_item ->> 'manufacturer'), ''),
            NULLIF(pg_catalog.btrim(v_item ->> 'model'), ''),
            NULLIF(pg_catalog.btrim(v_item ->> 'serial_number'), ''),
            v_quantity,
            NULLIF(pg_catalog.btrim(v_item ->> 'capacity_rating'), ''),
            NULLIF(pg_catalog.btrim(v_item ->> 'installation_location'), ''),
            v_start,
            v_end,
            NULLIF(pg_catalog.btrim(v_item ->> 'notes'), '')
        )
        RETURNING * INTO v_equipment;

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
            'equipment_created',
            'admin',
            pg_catalog.btrim(p_actor_reference),
            'Equipment registered: ' || v_equipment.equipment_name,
            pg_catalog.jsonb_build_object(
                'equipment_id', v_equipment.id,
                'equipment_category', v_equipment.equipment_category,
                'equipment_name', v_equipment.equipment_name,
                'batch_registration', true
            )
        );

        v_results := v_results || pg_catalog.jsonb_build_array(
            pg_catalog.to_jsonb(v_equipment)
        );
    END LOOP;

    RETURN v_results;
END;
$function$;

REVOKE ALL ON FUNCTION public.add_operations_project_equipment_batch(
    uuid, jsonb, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.add_operations_project_equipment_batch(
    uuid, jsonb, text
) TO service_role;

COMMIT;