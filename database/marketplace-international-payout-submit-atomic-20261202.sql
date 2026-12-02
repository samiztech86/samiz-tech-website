BEGIN;

-- Atomically save supplier international payout details,
-- reset payout routing pending review, and record audit events.

CREATE OR REPLACE FUNCTION public.submit_marketplace_supplier_international_payout(
    p_supplier_id uuid,
    p_encrypted_payload text,
    p_encryption_iv text,
    p_encryption_auth_tag text,
    p_encryption_version smallint,
    p_bank_country text,
    p_settlement_currency text,
    p_account_last4 text,
    p_actor_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_profile record;
    v_existing_status text;
    v_had_existing boolean := false;
    v_now timestamptz := now();
    v_event_type text;
BEGIN
    IF p_supplier_id IS NULL
       OR p_encrypted_payload IS NULL
       OR btrim(p_encrypted_payload) = ''
       OR p_encryption_iv IS NULL
       OR p_encryption_auth_tag IS NULL
       OR p_encryption_version IS NULL
       OR p_bank_country IS NULL
       OR p_settlement_currency IS NULL
       OR p_account_last4 IS NULL THEN
        RAISE EXCEPTION 'Required international payout data is missing.';
    END IF;

    IF p_encryption_version <> 1 THEN
        RAISE EXCEPTION 'Unsupported payout encryption version.';
    END IF;

    IF p_bank_country !~ '^[A-Z]{2}$'
       OR p_settlement_currency !~ '^[A-Z]{3}$'
       OR p_account_last4 !~ '^[0-9]{4}$' THEN
        RAISE EXCEPTION 'Invalid international payout metadata.';
    END IF;

    IF length(p_encrypted_payload) > 16000
       OR length(p_encryption_iv) > 128
       OR length(p_encryption_auth_tag) > 128 THEN
        RAISE EXCEPTION 'Encrypted payout data exceeds the permitted size.';
    END IF;

    -- Always lock the supplier profile before the payout record.
    -- This uses the same lock order as the payout-method function.
    SELECT
        id,
        business_name,
        verification_status,
        payout_method
    INTO v_profile
    FROM public.marketplace_supplier_profiles
    WHERE id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier profile not found.';
    END IF;

    IF v_profile.verification_status <> 'approved' THEN
        RAISE EXCEPTION 'Supplier must be approved before submitting international payout details.';
    END IF;

    SELECT review_status
    INTO v_existing_status
    FROM public.marketplace_supplier_international_payouts
    WHERE supplier_id = p_supplier_id
    FOR UPDATE;

    v_had_existing := FOUND;

    INSERT INTO public.marketplace_supplier_international_payouts (
        supplier_id,
        encrypted_payload,
        encryption_iv,
        encryption_auth_tag,
        encryption_version,
        bank_country,
        settlement_currency,
        account_last4,
        review_status,
        submitted_at,
        reviewed_at,
        reviewed_by,
        admin_note,
        updated_at
    )
    VALUES (
        p_supplier_id,
        p_encrypted_payload,
        p_encryption_iv,
        p_encryption_auth_tag,
        p_encryption_version,
        p_bank_country,
        p_settlement_currency,
        p_account_last4,
        'pending',
        v_now,
        NULL,
        NULL,
        NULL,
        v_now
    )
    ON CONFLICT (supplier_id)
    DO UPDATE SET
        encrypted_payload = EXCLUDED.encrypted_payload,
        encryption_iv = EXCLUDED.encryption_iv,
        encryption_auth_tag = EXCLUDED.encryption_auth_tag,
        encryption_version = EXCLUDED.encryption_version,
        bank_country = EXCLUDED.bank_country,
        settlement_currency = EXCLUDED.settlement_currency,
        account_last4 = EXCLUDED.account_last4,
        review_status = 'pending',
        submitted_at = v_now,
        reviewed_at = NULL,
        reviewed_by = NULL,
        admin_note = NULL,
        updated_at = v_now;

    -- Deactivate any previously selected payout route.
    UPDATE public.marketplace_supplier_profiles
    SET
        payout_method = 'not_configured',
        updated_at = v_now
    WHERE id = p_supplier_id
      AND payout_method <> 'not_configured';

    IF v_profile.payout_method <> 'not_configured' THEN
        INSERT INTO public.marketplace_supplier_payout_audit (
            supplier_id,
            event_type,
            actor_role,
            actor_id,
            actor_label,
            previous_status,
            new_status,
            note
        )
        VALUES (
            p_supplier_id,
            'payout_method_changed',
            'supplier',
            p_supplier_id::text,
            COALESCE(NULLIF(btrim(p_actor_label), ''), 'Supplier'),
            v_profile.payout_method,
            'not_configured',
            'Payout route automatically deactivated because international bank details were submitted or changed.'
        );
    END IF;

    v_event_type :=
        CASE
            WHEN v_had_existing THEN 'details_updated'
            ELSE 'details_submitted'
        END;

    INSERT INTO public.marketplace_supplier_payout_audit (
        supplier_id,
        event_type,
        actor_role,
        actor_id,
        actor_label,
        previous_status,
        new_status,
        note
    )
    VALUES (
        p_supplier_id,
        v_event_type,
        'supplier',
        p_supplier_id::text,
        COALESCE(NULLIF(btrim(p_actor_label), ''), 'Supplier'),
        v_existing_status,
        'pending',
        'International payout details submitted for administrator review.'
    );

    RETURN jsonb_build_object(
        'success', true,
        'supplier_id', p_supplier_id,
        'review_status', 'pending',
        'payout_method', 'not_configured',
        'submitted_at', v_now
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    public.submit_marketplace_supplier_international_payout(
        uuid, text, text, text, smallint, text, text, text, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.submit_marketplace_supplier_international_payout(
        uuid, text, text, text, smallint, text, text, text, text
    )
TO service_role;

COMMIT;