BEGIN;

CREATE OR REPLACE FUNCTION public.admin_confirm_marketplace_payable_merchant_settlement(
    p_payable_id uuid,
    p_settlement_reference text,
    p_admin_id text,
    p_admin_label text,
    p_note text DEFAULT NULL
)
RETURNS TABLE (
    result_payable_id uuid,
    result_supplier_id uuid,
    result_previous_status text,
    result_status text,
    result_settlement_reference text,
    result_confirmed_at timestamptz,
    result_available_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_payable public.marketplace_supplier_payables%ROWTYPE;
    v_reference text;
    v_admin_id text;
    v_admin_label text;
    v_note text;
    v_confirmed_at timestamptz;
BEGIN
    v_reference := NULLIF(trim(p_settlement_reference), '');
    v_admin_id := NULLIF(trim(p_admin_id), '');
    v_admin_label := NULLIF(trim(p_admin_label), '');
    v_note := NULLIF(trim(p_note), '');

    IF p_payable_id IS NULL
       OR v_reference IS NULL
       OR char_length(v_reference) > 200
       OR v_admin_id IS NULL
       OR char_length(v_admin_id) > 128
       OR v_admin_label IS NULL
       OR char_length(v_admin_label) > 120
       OR (v_note IS NOT NULL AND char_length(v_note) > 1000)
    THEN
        RAISE EXCEPTION 'Invalid merchant settlement confirmation details'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_payable
    FROM public.marketplace_supplier_payables
    WHERE id = p_payable_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier payable not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_payable.status <> 'awaiting_merchant_settlement' THEN
        RAISE EXCEPTION 'Payable is not awaiting merchant settlement'
            USING ERRCODE = '55000';
    END IF;

    v_confirmed_at := now();

    UPDATE public.marketplace_supplier_payables
    SET
        status = 'available',
        merchant_settlement_reference = v_reference,
        merchant_settlement_confirmed_at = v_confirmed_at,
        merchant_settlement_confirmed_by = v_admin_id,
        available_at = v_confirmed_at,
        updated_at = v_confirmed_at
    WHERE id = p_payable_id
    RETURNING * INTO v_payable;

    INSERT INTO public.marketplace_supplier_payout_events (
        supplier_id,
        payable_id,
        event_type,
        actor_role,
        actor_id,
        actor_label,
        previous_status,
        new_status,
        note,
        metadata
    )
    VALUES
    (
        v_payable.supplier_id,
        v_payable.id,
        'merchant_settlement_confirmed',
        'admin',
        v_admin_id,
        v_admin_label,
        'awaiting_merchant_settlement',
        'available',
        v_note,
        jsonb_build_object(
            'settlement_reference', v_reference,
            'confirmed_at', v_confirmed_at,
            'confirmation_source', 'admin'
        )
    ),
    (
        v_payable.supplier_id,
        v_payable.id,
        'payable_made_available',
        'admin',
        v_admin_id,
        v_admin_label,
        'awaiting_merchant_settlement',
        'available',
        v_note,
        jsonb_build_object(
            'settlement_reference', v_reference,
            'available_at', v_confirmed_at,
            'confirmation_source', 'admin'
        )
    );

    RETURN QUERY
    SELECT
        v_payable.id,
        v_payable.supplier_id,
        'awaiting_merchant_settlement'::text,
        v_payable.status,
        v_payable.merchant_settlement_reference,
        v_payable.merchant_settlement_confirmed_at,
        v_payable.available_at;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.admin_confirm_marketplace_payable_merchant_settlement(
        uuid, text, text, text, text
    )
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.admin_confirm_marketplace_payable_merchant_settlement(
        uuid, text, text, text, text
    )
TO service_role;

COMMIT;
