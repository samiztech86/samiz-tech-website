BEGIN;

-- Atomic creation of an equipment record and its audit event.
CREATE OR REPLACE FUNCTION public.add_operations_project_equipment(
    p_project_id uuid,
    p_equipment_category text,
    p_equipment_name text,
    p_manufacturer text,
    p_model text,
    p_serial_number text,
    p_quantity numeric,
    p_capacity_rating text,
    p_installation_location text,
    p_warranty_start_date date,
    p_warranty_end_date date,
    p_notes text,
    p_actor_reference text
)
RETURNS public.operations_project_equipment
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_equipment public.operations_project_equipment;
BEGIN
    IF p_actor_reference IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) = 0 THEN
        RAISE EXCEPTION 'A valid administrator reference is required.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.operations_projects
        WHERE id = p_project_id
    ) THEN
        RAISE EXCEPTION 'Project not found.';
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
        p_equipment_category,
        p_equipment_name,
        p_manufacturer,
        p_model,
        p_serial_number,
        COALESCE(p_quantity, 1),
        p_capacity_rating,
        p_installation_location,
        p_warranty_start_date,
        p_warranty_end_date,
        p_notes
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
            'equipment_name', v_equipment.equipment_name
        )
    );

    RETURN v_equipment;
END;
$function$;


-- Atomic update of an equipment record and its audit event.
CREATE OR REPLACE FUNCTION public.update_operations_project_equipment(
    p_project_id uuid,
    p_equipment_id uuid,
    p_equipment_category text,
    p_equipment_name text,
    p_manufacturer text,
    p_model text,
    p_serial_number text,
    p_quantity numeric,
    p_capacity_rating text,
    p_installation_location text,
    p_warranty_start_date date,
    p_warranty_end_date date,
    p_notes text,
    p_actor_reference text
)
RETURNS public.operations_project_equipment
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_equipment public.operations_project_equipment;
BEGIN
    IF p_actor_reference IS NULL
       OR pg_catalog.char_length(pg_catalog.btrim(p_actor_reference)) = 0 THEN
        RAISE EXCEPTION 'A valid administrator reference is required.';
    END IF;

    UPDATE public.operations_project_equipment
    SET
        equipment_category = p_equipment_category,
        equipment_name = p_equipment_name,
        manufacturer = p_manufacturer,
        model = p_model,
        serial_number = p_serial_number,
        quantity = COALESCE(p_quantity, 1),
        capacity_rating = p_capacity_rating,
        installation_location = p_installation_location,
        warranty_start_date = p_warranty_start_date,
        warranty_end_date = p_warranty_end_date,
        notes = p_notes
    WHERE id = p_equipment_id
      AND project_id = p_project_id
    RETURNING * INTO v_equipment;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Equipment record not found for this project.';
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
        'equipment_updated',
        'admin',
        pg_catalog.btrim(p_actor_reference),
        'Equipment record updated: ' || v_equipment.equipment_name,
        pg_catalog.jsonb_build_object(
            'equipment_id', v_equipment.id,
            'equipment_category', v_equipment.equipment_category,
            'equipment_name', v_equipment.equipment_name
        )
    );

    RETURN v_equipment;
END;
$function$;


REVOKE ALL ON FUNCTION public.add_operations_project_equipment(
    uuid, text, text, text, text, text, numeric, text, text, date, date, text, text
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_operations_project_equipment(
    uuid, uuid, text, text, text, text, text, numeric, text, text, date, date, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.add_operations_project_equipment(
    uuid, text, text, text, text, text, numeric, text, text, date, date, text, text
) TO service_role;

GRANT EXECUTE ON FUNCTION public.update_operations_project_equipment(
    uuid, uuid, text, text, text, text, text, numeric, text, text, date, date, text, text
) TO service_role;

COMMIT;