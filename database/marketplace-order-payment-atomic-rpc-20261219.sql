-- Atomic marketplace payment confirmation and supplier payable creation
-- Draft: local testing only; not yet applied to production.

CREATE OR REPLACE FUNCTION public.confirm_marketplace_order_payment_and_create_payable(
    p_order_id uuid,
    p_reference text,
    p_transaction_id bigint,
    p_amount_kobo bigint,
    p_currency text,
    p_paid_at timestamptz
)
RETURNS TABLE (
    result_order_id uuid,
    result_payment_status text,
    result_transaction_id bigint,
    result_paid_at timestamptz,
    payment_transitioned boolean,
    result_payable_id uuid,
    payable_created boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_order public.marketplace_orders%ROWTYPE;
    v_payable public.marketplace_supplier_payables%ROWTYPE;
    v_paid_at timestamptz;
BEGIN
    IF p_order_id IS NULL
       OR p_reference IS NULL
       OR pg_catalog.length(pg_catalog.btrim(p_reference)) = 0
       OR p_transaction_id IS NULL
       OR p_transaction_id <= 0
       OR p_amount_kobo IS NULL
       OR p_amount_kobo <= 0
       OR p_currency IS NULL
       OR p_paid_at IS NULL
    THEN
        RAISE EXCEPTION 'Invalid verified payment arguments.'
            USING ERRCODE = '22023';
    END IF;

    SELECT o.*
    INTO v_order
    FROM public.marketplace_orders AS o
    WHERE o.id = p_order_id
      AND o.paystack_reference = p_reference
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Marketplace order or payment reference not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_order.subtotal_kobo IS DISTINCT FROM p_amount_kobo
       OR v_order.currency IS DISTINCT FROM p_currency
    THEN
        RAISE EXCEPTION 'Verified payment amount or currency does not match the order.'
            USING ERRCODE = '22023';
    END IF;


    /*
     * Idempotent retry or concurrent request:
     * do not repeat the payment transition or create another payable.
     */
    IF v_order.payment_status = 'paid' THEN
        IF v_order.paystack_transaction_id IS DISTINCT FROM p_transaction_id
           OR v_order.paid_at IS NULL
        THEN
            RAISE EXCEPTION 'Paid order transaction details do not match.'
                USING ERRCODE = '55000';
        END IF;

        /*
         * Historical paid orders may predate routing snapshots.
         * Accept only the all-NULL historical state, and never create
         * a payable retrospectively from this idempotent retry.
         */
        IF v_order.payout_method_snapshot IS NULL
           AND v_order.paystack_subaccount_code_snapshot IS NULL
           AND v_order.paystack_environment_snapshot IS NULL
        THEN
            IF EXISTS (
                SELECT 1
                FROM public.marketplace_supplier_payables AS sp
                WHERE sp.order_id = v_order.id
            ) THEN
                RAISE EXCEPTION 'Historical paid order has an unexpected payable; reconciliation required.'
                    USING ERRCODE = '55000';
            END IF;

            result_payable_id := NULL;
        ELSIF v_order.payout_method_snapshot = 'international_bank'
           AND v_order.paystack_subaccount_code_snapshot IS NULL
           AND v_order.paystack_environment_snapshot IN ('test', 'live')
        THEN
            SELECT sp.*
            INTO v_payable
            FROM public.marketplace_supplier_payables AS sp
            WHERE sp.order_id = v_order.id;

            IF NOT FOUND
               OR v_payable.supplier_id IS DISTINCT FROM v_order.supplier_id
               OR v_payable.gross_subtotal_kobo IS DISTINCT FROM v_order.subtotal_kobo
               OR v_payable.samiz_commission_kobo IS DISTINCT FROM v_order.commission_kobo
               OR v_payable.supplier_amount_kobo IS DISTINCT FROM v_order.supplier_amount_kobo
               OR v_payable.source_currency IS DISTINCT FROM v_order.currency
               OR v_payable.status NOT IN (
                   'awaiting_merchant_settlement',
                   'available',
                   'on_hold',
                   'partially_paid',
                   'paid'
               )
            THEN
                RAISE EXCEPTION 'Paid international order payable requires reconciliation.'
                    USING ERRCODE = '55000';
            END IF;

            result_payable_id := v_payable.id;
        ELSIF v_order.payout_method_snapshot = 'paystack_subaccount'
           AND v_order.paystack_subaccount_code_snapshot ~ '^ACCT_[A-Za-z0-9]+$'
           AND v_order.paystack_environment_snapshot IN ('test', 'live')
        THEN
            IF EXISTS (
                SELECT 1
                FROM public.marketplace_supplier_payables AS sp
                WHERE sp.order_id = v_order.id
            ) THEN
                RAISE EXCEPTION 'Paystack-subaccount order has an unexpected international payable.'
                    USING ERRCODE = '55000';
            END IF;

            result_payable_id := NULL;
        ELSE
            RAISE EXCEPTION 'Unsupported payout route snapshot.'
                USING ERRCODE = '55000';
        END IF;

        result_order_id := v_order.id;
        result_payment_status := v_order.payment_status;
        result_transaction_id := v_order.paystack_transaction_id;
        result_paid_at := v_order.paid_at;
        payment_transitioned := false;
        payable_created := false;

        RETURN NEXT;
        RETURN;
    END IF;

    IF v_order.payment_status <> 'pending' THEN
        RAISE EXCEPTION 'Order is not eligible for automatic payment confirmation.'
            USING ERRCODE = '55000';
    END IF;

    IF v_order.payout_method_snapshot IS NULL
       OR v_order.paystack_environment_snapshot IS NULL
       OR v_order.paystack_environment_snapshot NOT IN ('test', 'live')
    THEN
        RAISE EXCEPTION 'Pending order has an incomplete payout routing snapshot.'
            USING ERRCODE = '55000';
    END IF;

    IF v_order.payout_method_snapshot = 'paystack_subaccount' THEN
        IF v_order.paystack_subaccount_code_snapshot IS NULL
           OR v_order.paystack_subaccount_code_snapshot !~ '^ACCT_[A-Za-z0-9]+$'
        THEN
            RAISE EXCEPTION 'Paystack subaccount snapshot is invalid.'
                USING ERRCODE = '55000';
        END IF;
    ELSIF v_order.payout_method_snapshot = 'international_bank' THEN
        IF v_order.paystack_subaccount_code_snapshot IS NOT NULL THEN
            RAISE EXCEPTION 'International bank route must not contain a Paystack subaccount snapshot.'
                USING ERRCODE = '55000';
        END IF;
    ELSE
        RAISE EXCEPTION 'Unsupported payout route snapshot.'
            USING ERRCODE = '55000';
    END IF;

    v_paid_at := p_paid_at;

    UPDATE public.marketplace_orders
    SET
        payment_status = 'paid',
        paystack_transaction_id = p_transaction_id,
        paid_at = v_paid_at,
        updated_at = pg_catalog.now()
    WHERE id = v_order.id
      AND payment_status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order payment transition failed.'
            USING ERRCODE = '40001';
    END IF;

    result_payable_id := NULL;
    payable_created := false;

    IF v_order.payout_method_snapshot = 'international_bank' THEN
        INSERT INTO public.marketplace_supplier_payables (
            order_id,
            supplier_id,
            source_currency,
            gross_subtotal_kobo,
            samiz_commission_kobo,
            supplier_amount_kobo,
            status
        )
        VALUES (
            v_order.id,
            v_order.supplier_id,
            v_order.currency,
            v_order.subtotal_kobo,
            v_order.commission_kobo,
            v_order.supplier_amount_kobo,
            'awaiting_merchant_settlement'
        )
        RETURNING id INTO result_payable_id;

        INSERT INTO public.marketplace_supplier_payout_events (
            supplier_id,
            payable_id,
            event_type,
            actor_role,
            actor_id,
            actor_label,
            new_status,
            note,
            metadata
        )
        VALUES (
            v_order.supplier_id,
            result_payable_id,
            'payable_created',
            'system',
            'paystack_verification',
            'Paystack payment verification',
            'awaiting_merchant_settlement',
            'Paystack payment verified; merchant settlement is still pending.',
            pg_catalog.jsonb_build_object(
                'order_id', v_order.id,
                'paystack_reference', v_order.paystack_reference,
                'paystack_transaction_id', p_transaction_id,
                'amount_kobo', p_amount_kobo,
                'currency', p_currency
            )
        );

        payable_created := true;
    END IF;

    result_order_id := v_order.id;
    result_payment_status := 'paid';
    result_transaction_id := p_transaction_id;
    result_paid_at := v_paid_at;
    payment_transitioned := true;

    RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_marketplace_order_payment_and_create_payable(
    uuid, text, bigint, bigint, text, timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.confirm_marketplace_order_payment_and_create_payable(
    uuid, text, bigint, bigint, text, timestamptz
) TO service_role;
