BEGIN;

-- Atomically review international supplier payout details.
-- Approval requires a recent administrator access audit event.
-- Rejection and disabling deactivate the international payout route.

CREATE OR REPLACE FUNCTION public.admin_review_marketplace_supplier_international_payout(
    p_supplier_id uuid,
    p_expected_status text,
    p_action text,
    p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_profile record;
    v_payout record;
    v_new_status text;
    v_event_type text;
    v_now timestamptz := now();
    v_previous_method text;
BEGIN
    IF p_supplier_id IS NULL
       OR p_expected_status IS NULL
       OR p_action IS NULL THEN
        RAISE EXCEPTION 'Required review parameters are missing.';
    END IF;

    IF p_action NOT IN ('approve', 'reject', 'disable') THEN
        RAISE EXCEPTION 'Invalid payout review action.';
    END IF;

    IF p_expected_status NOT IN (
        'pending', 'approved', 'rejected', 'disabled'
    ) THEN
        RAISE EXCEPTION 'Invalid expected payout review status.';
    END IF;

    IF p_note IS NOT NULL AND length(p_note) > 1000 THEN
        RAISE EXCEPTION 'Admin note must not exceed 1,000 characters.';
    END IF;

    IF p_action = 'reject'
       AND NULLIF(btrim(p_note), '') IS NULL THEN
        RAISE EXCEPTION 'A reason is required when rejecting payout details.';
    END IF;

    v_new_status :=
        CASE p_action
            WHEN 'approve' THEN 'approved'
            WHEN 'reject' THEN 'rejected'
            WHEN 'disable' THEN 'disabled'
        END;

    v_event_type :=
        CASE p_action
            WHEN 'approve' THEN 'details_approved'
            WHEN 'reject' THEN 'details_rejected'
            WHEN 'disable' THEN 'details_disabled'
        END;

    -- Lock supplier first, matching the other payout functions.
    SELECT id, payout_method
    INTO v_profile
    FROM public.marketplace_supplier_profiles
    WHERE id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier profile not found.';
    END IF;

    -- Then lock the international payout record.
    SELECT supplier_id, review_status
    INTO v_payout
    FROM public.marketplace_supplier_international_payouts
    WHERE supplier_id = p_supplier_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payout record not found.';
    END IF;

    IF v_payout.review_status IS DISTINCT FROM p_expected_status THEN
        RAISE EXCEPTION 'Payout record changed during review. Refresh and try again.';
    END IF;

    IF v_payout.review_status = v_new_status THEN
        RAISE EXCEPTION 'This payout review status is already selected.';
    END IF;

    -- Approval requires an administrator access record within 30 minutes.
    IF p_action = 'approve' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.marketplace_supplier_payout_audit a
            WHERE a.supplier_id = p_supplier_id
              AND a.event_type = 'details_accessed'
              AND a.actor_role = 'admin'
              AND a.actor_id = 'admin'
              AND a.created_at >= v_now - interval '30 minutes'
        ) THEN
            RAISE EXCEPTION 'Open and review the supplier bank details before approval.';
        END IF;
    END IF;

    UPDATE public.marketplace_supplier_international_payouts
    SET
        review_status = v_new_status,
        reviewed_at = v_now,
        reviewed_by = 'admin',
        admin_note = NULLIF(btrim(p_note), ''),
        updated_at = v_now
    WHERE supplier_id = p_supplier_id;

    -- Rejection or disabling must invalidate an active international route.
    IF p_action IN ('reject', 'disable')
       AND v_profile.payout_method = 'international_bank' THEN

        UPDATE public.marketplace_supplier_profiles
        SET
            payout_method = 'not_configured',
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
            'international_bank',
            'not_configured',
            'International payout route deactivated following payout details review.'
        );
    END IF;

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
        'admin',
        'admin',
        'Samiz admin',
        v_payout.review_status,
        v_new_status,
        COALESCE(
            NULLIF(btrim(p_note), ''),
            'International payout details ' || v_new_status || ' by admin.'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'supplier_id', p_supplier_id,
        'review_status', v_new_status,
        'reviewed_at', v_now,
        'previous_status', v_payout.review_status
    );
END;
$function$;

REVOKE ALL ON FUNCTION
    public.admin_review_marketplace_supplier_international_payout(
        uuid, text, text, text
    )
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.admin_review_marketplace_supplier_international_payout(
        uuid, text, text, text
    )
TO service_role;

COMMIT;