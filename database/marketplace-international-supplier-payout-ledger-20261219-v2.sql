-- Samiz Marketplace: international supplier payout ledger foundation
-- Forward-only, additive migration.
--
-- Compatibility guarantees:
--   * Does not alter or remove existing payment, fulfilment, settlement,
--     supplier-profile, or beneficiary-review columns or functions.
--   * Existing orders retain NULL routing snapshots and are not backfilled.
--   * Nigerian Paystack subaccount routing remains supported.
--   * This migration creates ledger structures only; it does not change
--     checkout, Paystack verification, or initiate any transfers.
--
-- IMPORTANT:
--   * Apply only after reviewing against the live production schema.
--   * Allocation totals and reversal balances must be enforced by the
--     transactional RPCs implemented in the next stage.
--   * Do not grant browser roles direct access to these financial tables.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Order-level routing snapshot columns and consistency checks.
-- Historical orders may have all three values NULL and are not backfilled.
-- Checkout application code must write complete, consistent snapshots
-- for every new order. Snapshot immutability is deferred to a follow-up.
-- ---------------------------------------------------------------------------

ALTER TABLE public.marketplace_orders
    ADD COLUMN IF NOT EXISTS payout_method_snapshot text,
    ADD COLUMN IF NOT EXISTS paystack_subaccount_code_snapshot text,
    ADD COLUMN IF NOT EXISTS paystack_environment_snapshot text;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.marketplace_orders'::regclass
          AND conname = 'marketplace_orders_payout_method_snapshot_check'
    ) THEN
        ALTER TABLE public.marketplace_orders
            ADD CONSTRAINT marketplace_orders_payout_method_snapshot_check
            CHECK (
                payout_method_snapshot IS NULL
                OR payout_method_snapshot IN (
                    'paystack_subaccount',
                    'international_bank'
                )
            ) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.marketplace_orders'::regclass
          AND conname = 'marketplace_orders_paystack_environment_snapshot_check'
    ) THEN
        ALTER TABLE public.marketplace_orders
            ADD CONSTRAINT marketplace_orders_paystack_environment_snapshot_check
            CHECK (
                paystack_environment_snapshot IS NULL
                OR paystack_environment_snapshot IN ('test', 'live')
            ) NOT VALID;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.marketplace_orders'::regclass
          AND conname = 'marketplace_orders_payout_route_snapshot_consistency_check'
    ) THEN
        ALTER TABLE public.marketplace_orders
            ADD CONSTRAINT marketplace_orders_payout_route_snapshot_consistency_check
            CHECK (
                (
                    payout_method_snapshot IS NULL
                    AND paystack_subaccount_code_snapshot IS NULL
                    AND paystack_environment_snapshot IS NULL
                )
                OR
                (
                    payout_method_snapshot IS NOT NULL
                    AND paystack_environment_snapshot IS NOT NULL
                    AND paystack_environment_snapshot IN ('test', 'live')
                    AND (
                        (
                            payout_method_snapshot = 'paystack_subaccount'
                            AND paystack_subaccount_code_snapshot IS NOT NULL
                            AND paystack_subaccount_code_snapshot
                                ~ '^ACCT_[A-Za-z0-9]+$'
                        )
                        OR
                        (
                            payout_method_snapshot = 'international_bank'
                            AND paystack_subaccount_code_snapshot IS NULL
                        )
                    )
                )
            ) NOT VALID;
    END IF;
END;
$migration$;

-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- Snapshot immutability is intentionally deferred.
-- First deploy checkout code that writes complete routing snapshots.
-- A separate follow-up migration will enforce snapshot immutability.
-- 2. Supplier payables.
-- One payable per paid marketplace order. Payables are initially unavailable
-- until merchant settlement is separately confirmed by a later workflow.
-- supplier_id intentionally has no FK so financial history survives deletion.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payables (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id uuid NOT NULL
        REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
    supplier_id uuid NOT NULL,

    source_currency char(3) NOT NULL DEFAULT 'NGN',
    gross_subtotal_kobo bigint NOT NULL,
    samiz_commission_kobo bigint NOT NULL,
    supplier_amount_kobo bigint NOT NULL,

    status text NOT NULL DEFAULT 'awaiting_merchant_settlement',

    merchant_settlement_reference text,
    merchant_settlement_confirmed_at timestamptz,
    merchant_settlement_confirmed_by text,

    available_at timestamptz,
    paid_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payables_order_unique
        UNIQUE (order_id),

    CONSTRAINT marketplace_supplier_payables_currency_check
        CHECK (source_currency = 'NGN'),

    CONSTRAINT marketplace_supplier_payables_amounts_check
        CHECK (
            gross_subtotal_kobo > 0
            AND samiz_commission_kobo >= 0
            AND supplier_amount_kobo > 0
            AND gross_subtotal_kobo =
                samiz_commission_kobo + supplier_amount_kobo
        ),

    CONSTRAINT marketplace_supplier_payables_status_check
        CHECK (
            status IN (
                'awaiting_merchant_settlement',
                'available',
                'on_hold',
                'partially_paid',
                'paid'
            )
        ),

    CONSTRAINT marketplace_supplier_payables_settlement_evidence_check
        CHECK (
            (
                merchant_settlement_confirmed_at IS NULL
                AND merchant_settlement_confirmed_by IS NULL
            )
            OR
            (
                merchant_settlement_confirmed_at IS NOT NULL
                AND merchant_settlement_confirmed_by IS NOT NULL
                AND char_length(trim(merchant_settlement_confirmed_by)) > 0
            )
        ),

    CONSTRAINT marketplace_supplier_payables_available_check
        CHECK (
            status NOT IN ('available', 'partially_paid', 'paid')
            OR (
                merchant_settlement_confirmed_at IS NOT NULL
                AND available_at IS NOT NULL
            )
        ),

    CONSTRAINT marketplace_supplier_payables_paid_check
        CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payables_supplier_status_created_idx
    ON public.marketplace_supplier_payables
        (supplier_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payables_status_created_idx
    ON public.marketplace_supplier_payables
        (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Actual payout transactions.
-- Allocation amounts are source NGN kobo.
-- transferred_amount_minor and fee_amount_minor use destination-currency
-- minor units. FX rate means destination major units per one NGN.
-- No bank account credentials are copied into this table.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    supplier_id uuid NOT NULL,

    payout_method text NOT NULL DEFAULT 'international_bank',
    status text NOT NULL DEFAULT 'draft',

    source_currency char(3) NOT NULL DEFAULT 'NGN',
    destination_country char(2) NOT NULL,
    destination_currency char(3) NOT NULL,

    fx_rate numeric(24, 12),
    transferred_amount_minor bigint,
    fee_amount_minor bigint NOT NULL DEFAULT 0,

    external_transfer_reference text,
    transfer_date date,
    evidence_storage_path text,
    evidence_note text,

    initiated_by text,
    initiated_at timestamptz,
    confirmed_by text,
    confirmed_at timestamptz,

    failure_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payouts_method_check
        CHECK (payout_method = 'international_bank'),

    CONSTRAINT marketplace_supplier_payouts_status_check
        CHECK (
            status IN ('draft', 'processing', 'paid', 'failed', 'cancelled')
        ),

    CONSTRAINT marketplace_supplier_payouts_currency_check
        CHECK (
            source_currency = 'NGN'
            AND destination_country ~ '^[A-Z]{2}$'
            AND destination_currency ~ '^[A-Z]{3}$'
        ),

    CONSTRAINT marketplace_supplier_payouts_fx_check
        CHECK (fx_rate IS NULL OR fx_rate > 0),

    CONSTRAINT marketplace_supplier_payouts_amount_check
        CHECK (
            (transferred_amount_minor IS NULL OR transferred_amount_minor > 0)
            AND fee_amount_minor >= 0
        ),

    CONSTRAINT marketplace_supplier_payouts_paid_evidence_check
        CHECK (
            status <> 'paid'
            OR (
                transferred_amount_minor IS NOT NULL
                AND fx_rate IS NOT NULL
                AND external_transfer_reference IS NOT NULL
                AND char_length(trim(external_transfer_reference)) > 0
                AND transfer_date IS NOT NULL
                AND confirmed_by IS NOT NULL
                AND char_length(trim(confirmed_by)) > 0
                AND confirmed_at IS NOT NULL
            )
        )
);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payouts_supplier_created_idx
    ON public.marketplace_supplier_payouts (supplier_id, created_at DESC);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payouts_status_created_idx
    ON public.marketplace_supplier_payouts (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Payout allocations.
-- Allocation rows are immutable. Corrections use separate reversal records.
-- Allocation totals and reversal balances MUST be enforced transactionally
-- by the allocation/reversal RPCs in the next implementation stage.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payout_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    payout_id uuid NOT NULL
        REFERENCES public.marketplace_supplier_payouts(id) ON DELETE RESTRICT,
    payable_id uuid NOT NULL
        REFERENCES public.marketplace_supplier_payables(id) ON DELETE RESTRICT,

    allocated_amount_kobo bigint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payout_allocations_amount_check
        CHECK (allocated_amount_kobo > 0),

    CONSTRAINT marketplace_supplier_payout_allocations_pair_unique
        UNIQUE (payout_id, payable_id)
);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_allocations_payable_idx
    ON public.marketplace_supplier_payout_allocations (payable_id);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_allocations_payout_idx
    ON public.marketplace_supplier_payout_allocations (payout_id);

-- ---------------------------------------------------------------------------
-- 5. Allocation reversals.
-- Reversals are separate append-only records; the original allocation is
-- never edited or deleted. The RPC must lock the allocation/payable and
-- enforce that cumulative reversals do not exceed the original allocation.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payout_allocation_reversals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    allocation_id uuid NOT NULL
        REFERENCES public.marketplace_supplier_payout_allocations(id)
        ON DELETE RESTRICT,

    reversed_amount_kobo bigint NOT NULL,
    reason text NOT NULL,
    actor_role text NOT NULL,
    actor_id text,
    actor_label text,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payout_allocation_reversals_amount_check
        CHECK (reversed_amount_kobo > 0),

    CONSTRAINT marketplace_supplier_payout_allocation_reversals_reason_check
        CHECK (char_length(trim(reason)) BETWEEN 3 AND 1000),

    CONSTRAINT marketplace_supplier_payout_allocation_reversals_actor_check
        CHECK (actor_role = 'admin')
);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_allocation_reversals_allocation_idx
    ON public.marketplace_supplier_payout_allocation_reversals
        (allocation_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. Append-only payout event history.
-- supplier_id intentionally has no FK to preserve historical audit records.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payout_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    supplier_id uuid NOT NULL,
    payout_id uuid
        REFERENCES public.marketplace_supplier_payouts(id) ON DELETE RESTRICT,
    payable_id uuid
        REFERENCES public.marketplace_supplier_payables(id) ON DELETE RESTRICT,

    event_type text NOT NULL,
    actor_role text NOT NULL,
    actor_id text,
    actor_label text,

    previous_status text,
    new_status text,
    note text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payout_events_type_check
        CHECK (
            event_type IN (
                'payable_created',
                'merchant_settlement_confirmed',
                'payable_made_available',
                'payable_placed_on_hold',
                'payout_created',
                'payout_processing',
                'payout_failed',
                'payout_cancelled',
                'payout_paid',
                'allocation_created',
                'allocation_reversed',
                'reconciliation_note'
            )
        ),

    CONSTRAINT marketplace_supplier_payout_events_actor_check
        CHECK (actor_role IN ('admin', 'system')),

    CONSTRAINT marketplace_supplier_payout_events_metadata_check
        CHECK (jsonb_typeof(metadata) = 'object'),

    CONSTRAINT marketplace_supplier_payout_events_subject_check
        CHECK (payout_id IS NOT NULL OR payable_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_events_supplier_created_idx
    ON public.marketplace_supplier_payout_events (supplier_id, created_at DESC);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_events_payout_created_idx
    ON public.marketplace_supplier_payout_events (payout_id, created_at DESC);

CREATE INDEX IF NOT EXISTS marketplace_supplier_payout_events_payable_created_idx
    ON public.marketplace_supplier_payout_events (payable_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 7. Append-only protection for financial history.
-- Trigger function blocks UPDATE/DELETE on events, allocations and reversals.
-- Reversal RPCs insert reversal rows; they do not mutate original allocations.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_marketplace_supplier_payout_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
BEGIN
    RAISE EXCEPTION
        'Marketplace supplier payout ledger history is append-only'
        USING ERRCODE = '55000';
END;
$function$;

DO $triggers$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'public.marketplace_supplier_payout_events'::regclass
          AND tgname = 'marketplace_supplier_payout_events_immutable'
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER marketplace_supplier_payout_events_immutable
            BEFORE UPDATE OR DELETE
            ON public.marketplace_supplier_payout_events
            FOR EACH ROW
            EXECUTE FUNCTION public.prevent_marketplace_supplier_payout_ledger_mutation();
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'public.marketplace_supplier_payout_allocations'::regclass
          AND tgname = 'marketplace_supplier_payout_allocations_immutable'
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER marketplace_supplier_payout_allocations_immutable
            BEFORE UPDATE OR DELETE
            ON public.marketplace_supplier_payout_allocations
            FOR EACH ROW
            EXECUTE FUNCTION public.prevent_marketplace_supplier_payout_ledger_mutation();
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'public.marketplace_supplier_payout_allocation_reversals'::regclass
          AND tgname = 'marketplace_supplier_payout_allocation_reversals_immutable'
          AND NOT tgisinternal
    ) THEN
        CREATE TRIGGER marketplace_supplier_payout_allocation_reversals_immutable
            BEFORE UPDATE OR DELETE
            ON public.marketplace_supplier_payout_allocation_reversals
            FOR EACH ROW
            EXECUTE FUNCTION public.prevent_marketplace_supplier_payout_ledger_mutation();
    END IF;
END;
$triggers$;

-- ---------------------------------------------------------------------------
-- 8. Private server-side access only.
-- ---------------------------------------------------------------------------

ALTER TABLE public.marketplace_supplier_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_supplier_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_supplier_payout_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_supplier_payout_allocation_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_supplier_payout_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.marketplace_supplier_payables
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_supplier_payouts
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_allocations
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_allocation_reversals
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_events
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.marketplace_supplier_payables FROM service_role;
REVOKE ALL ON TABLE public.marketplace_supplier_payouts FROM service_role;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_allocations FROM service_role;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_allocation_reversals FROM service_role;
REVOKE ALL ON TABLE public.marketplace_supplier_payout_events FROM service_role;

GRANT SELECT ON TABLE public.marketplace_supplier_payables TO service_role;
GRANT SELECT ON TABLE public.marketplace_supplier_payouts TO service_role;
GRANT SELECT ON TABLE public.marketplace_supplier_payout_allocations TO service_role;
GRANT SELECT ON TABLE public.marketplace_supplier_payout_allocation_reversals TO service_role;
GRANT SELECT ON TABLE public.marketplace_supplier_payout_events TO service_role;

REVOKE ALL ON FUNCTION public.prevent_marketplace_supplier_payout_ledger_mutation()
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
