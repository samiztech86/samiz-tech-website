BEGIN;

-- Samiz Marketplace: Atomic administrator payout-method selection
-- Updates supplier routing and writes the audit event in one transaction.

CREATE OR REPLACE FUNCTION public.admin_set_marketplace_supplier_payout_method(
    p_supplier_id uuid,
    p_expected_method text,
    p_new_method text,
    p_use_test_subaccount boolean,
    p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_profile record;
    v_subaccount_code text;
    v_international_status text;
    v_now timestamptz := now();
BEGIN
    IF p_supplier_id IS NULL
       OR p_expected_method IS NULL
       OR p_new_method IS NULL
       OR p_use_test_subaccount IS NULL THEN
        RAISE EXCEPTION 'Required payout-method parameters are missing.';
    END IF;

    IF p_new_method NOT IN (
        'not_configured',
        'paystack_subaccount',
        'international_bank'
    ) THEN
        RAISE EXCEPTION 'Invalid payout method.';
    END IF;

    IF p_expected_method NOT IN (
        'not_configured',
        'paystack_subaccount',
        'international_bank'
    ) THEN
        RAISE EXCEPTION 'Invalid expected payout method.';
    END IF;

    IF p_note IS NOT NULL AND length(p_note) > 1000 THEN
        RAISE EXCEPTION 'Payout-method note is too long.';
    END IF;

    SELECT
        id,
        verification_status,
        payout_method,
        payout_status,
        payout_subaccount_code,
        payout_subaccount_code_test
    INTO v_profile
    FROM public.marketplace_supplier_profiles
    WHERE id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier not found.';
    END IF;

    IF v_profile.payout_method IS DISTINCT FROM p_expected_method THEN
        RAISE EXCEPTION 'Payout method changed. Refresh and try again.';
    END IF;

    IF v_profile.payout_method = p_new_method THEN
        RAISE EXCEPTION 'This payout method is already selected.';
    END IF;

    IF p_new_method <> 'not_configured'
       AND v_profile.verification_status <> 'approved' THEN
        RAISE EXCEPTION 'Supplier must be approved before activating a payout method.';
    END IF;

    IF p_new_method = 'paystack_subaccount' THEN
        IF v_profile.payout_status <> 'active' THEN
            RAISE EXCEPTION 'Supplier does not have an active Paystack payout configuration.';
        END IF;

        v_subaccount_code :=
            CASE
                WHEN p_use_test_subaccount
                    THEN v_profile.payout_subaccount_code_test
                ELSE v_profile.payout_subaccount_code
            END;

        IF v_subaccount_code IS NULL
           OR v_subaccount_code !~ '^ACCT_[A-Za-z0-9]+$' THEN
            RAISE EXCEPTION 'A valid Paystack subaccount is not configured for the current environment.';
        END IF;
    END IF;

    IF p_new_method = 'international_bank' THEN
        SELECT review_status
        INTO v_international_status
        FROM public.marketplace_supplier_international_payouts
        WHERE supplier_id = p_supplier_id
        FOR UPDATE;

        IF NOT FOUND OR v_international_status <> 'approved' THEN
            RAISE EXCEPTION 'International bank details must be approved before activation.';
        END IF;
    END IF;

    UPDATE public.marketplace_supplier_profiles
    SET
        payout_method = p_new_method,
        updated_at = v_now
    WHERE id = p_supplier_id;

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
        'admin',
        'admin',
        'Samiz admin',
        v_profile.payout_method,
        p_new_method,
        COALESCE(
            NULLIF(btrim(p_note), ''),
            'Supplier payout method changed by administrator.'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'supplier_id', p_supplier_id,
        'previous_method', v_profile.payout_method,
        'payout_method', p_new_method,
        'updated_at', v_now
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    public.admin_set_marketplace_supplier_payout_method(
        uuid, text, text, boolean, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.admin_set_marketplace_supplier_payout_method(
        uuid, text, text, boolean, text
    )
TO service_role;

COMMIT;