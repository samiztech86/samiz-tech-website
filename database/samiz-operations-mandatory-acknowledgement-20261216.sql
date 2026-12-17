BEGIN;

-- Ensure every newly created Operations project receives
-- exactly one pending client handover acknowledgement item.
-- Existing project records are not modified.

CREATE OR REPLACE FUNCTION public.create_operations_project(
    p_client_name text,
    p_client_company text,
    p_client_email text,
    p_client_phone text,
    p_project_title text,
    p_project_location text,
    p_project_scope text,
    p_contract_value numeric,
    p_currency text,
    p_internal_notes text,
    p_actor_reference text
)
RETURNS SETOF public.operations_projects
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_project public.operations_projects%ROWTYPE;
    v_year integer;
    v_existing_max bigint;
    v_next_number bigint;
    v_project_reference text;
    v_acknowledgement_id uuid;
BEGIN
    -- Preserve existing input validations.
    IF p_client_name IS NULL
       OR length(trim(p_client_name)) < 2
       OR length(p_client_name) > 150 THEN
        RAISE EXCEPTION 'Invalid client name.';
    END IF;

    IF p_client_phone IS NULL
       OR length(trim(p_client_phone)) < 7
       OR length(p_client_phone) > 30 THEN
        RAISE EXCEPTION 'Invalid client phone.';
    END IF;

    IF p_project_title IS NULL
       OR length(trim(p_project_title)) < 3
       OR length(p_project_title) > 200 THEN
        RAISE EXCEPTION 'Invalid project title.';
    END IF;

    IF p_project_location IS NULL
       OR length(trim(p_project_location)) < 2
       OR length(p_project_location) > 250 THEN
        RAISE EXCEPTION 'Invalid project location.';
    END IF;

    IF p_project_scope IS NULL
       OR length(trim(p_project_scope)) < 5
       OR length(p_project_scope) > 10000 THEN
        RAISE EXCEPTION 'Invalid project scope.';
    END IF;

    IF p_client_email IS NOT NULL
       AND length(p_client_email) > 254 THEN
        RAISE EXCEPTION 'Invalid client email.';
    END IF;

    IF p_contract_value IS NOT NULL
       AND p_contract_value < 0 THEN
        RAISE EXCEPTION 'Contract value cannot be negative.';
    END IF;

    IF p_currency IS NULL
       OR p_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'Currency must be a three-letter uppercase code.';
    END IF;

    -- Use the current Lagos calendar year.
    v_year := EXTRACT(
        YEAR FROM (clock_timestamp() AT TIME ZONE 'Africa/Lagos')
    )::integer;

    -- Account for existing references using the current format.
    SELECT COALESCE(
        MAX(
            substring(
                project_reference
                FROM '^SMT-OPS-[0-9]{4}-([0-9]{1,18})$'
            )::bigint
        ),
        0
    )
    INTO v_existing_max
    FROM public.operations_projects
    WHERE project_reference ~
        format('^SMT-OPS-%s-[0-9]{1,18}$', v_year);

    -- Atomically reserve the next reference number.
    INSERT INTO public.operations_project_reference_counters (
        reference_year,
        last_number
    )
    VALUES (
        v_year,
        v_existing_max + 1
    )
    ON CONFLICT (reference_year)
    DO UPDATE SET
        last_number = GREATEST(
            operations_project_reference_counters.last_number,
            EXCLUDED.last_number - 1
        ) + 1,
        updated_at = clock_timestamp()
    RETURNING last_number INTO v_next_number;

    v_project_reference := format(
        'SMT-OPS-%s-%s',
        v_year,
        lpad(v_next_number::text, 3, '0')
    );

    -- Create the project.
    INSERT INTO public.operations_projects (
        project_reference,
        client_name,
        client_company,
        client_email,
        client_phone,
        project_title,
        project_location,
        project_scope,
        contract_value,
        currency,
        status,
        internal_notes
    )
    VALUES (
        v_project_reference,
        trim(p_client_name),
        nullif(trim(p_client_company), ''),
        nullif(trim(p_client_email), ''),
        trim(p_client_phone),
        trim(p_project_title),
        trim(p_project_location),
        trim(p_project_scope),
        p_contract_value,
        p_currency,
        'draft',
        nullif(trim(p_internal_notes), '')
    )
    RETURNING * INTO v_project;

    -- Automatically add the mandatory client acknowledgement.
    INSERT INTO public.operations_checklist_items (
        project_id,
        checklist_stage,
        item_description,
        status,
        sort_order
    )
    VALUES (
        v_project.id,
        'handover',
        'Obtain client handover acknowledgement.',
        'pending',
        0
    )
    RETURNING id INTO v_acknowledgement_id;

    -- Preserve the existing project-created audit event,
    -- with the acknowledgement item ID added for traceability.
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
        'project_created',
        'admin',
        nullif(trim(p_actor_reference), ''),
        'New installation project registered.',
        jsonb_build_object(
            'project_reference', v_project.project_reference,
            'initial_status', 'draft',
            'mandatory_handover_acknowledgement_id',
                v_acknowledgement_id
        )
    );

    RETURN NEXT v_project;
END;
$function$;

COMMIT;