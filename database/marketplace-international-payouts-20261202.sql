-- Samiz Marketplace: International supplier payout profiles
-- Forward-only migration. Nigerian Paystack workflow remains unchanged.

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_international_payouts (
    supplier_id uuid PRIMARY KEY
        REFERENCES public.marketplace_supplier_profiles(id)
        ON DELETE CASCADE,

    encrypted_payload text NOT NULL,
    encryption_iv text NOT NULL,
    encryption_auth_tag text NOT NULL,
    encryption_version smallint NOT NULL DEFAULT 1,

    bank_country char(2) NOT NULL,
    settlement_currency char(3) NOT NULL,
    account_last4 char(4) NOT NULL,

    review_status text NOT NULL DEFAULT 'pending',
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    reviewed_by text,
    admin_note text,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_int_payout_version_check
        CHECK (encryption_version = 1),

    CONSTRAINT marketplace_supplier_int_payout_country_check
        CHECK (bank_country ~ '^[A-Z]{2}$'),

    CONSTRAINT marketplace_supplier_int_payout_currency_check
        CHECK (settlement_currency ~ '^[A-Z]{3}$'),

    CONSTRAINT marketplace_supplier_int_payout_last4_check
        CHECK (account_last4 ~ '^[0-9]{4}$'),

    CONSTRAINT marketplace_supplier_int_payout_status_check
        CHECK (review_status IN ('pending', 'approved', 'rejected', 'disabled')),

    CONSTRAINT marketplace_supplier_int_payout_review_check
        CHECK (
            review_status NOT IN ('approved', 'rejected')
            OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
        )
);

CREATE TABLE IF NOT EXISTS public.marketplace_supplier_payout_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Retain the supplier UUID as historical audit information.
    -- Intentionally no foreign key: audit history survives account deletion.
    supplier_id uuid,

    event_type text NOT NULL,
    actor_role text NOT NULL,
    actor_id text,
    actor_label text,

    previous_status text,
    new_status text,
    note text,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT marketplace_supplier_payout_audit_event_check
        CHECK (
            event_type IN (
                'details_submitted',
                'details_updated',
                'details_reviewed',
                'details_approved',
                'details_rejected',
                'details_disabled',
                'details_accessed'
            )
        ),

    CONSTRAINT marketplace_supplier_payout_audit_actor_check
        CHECK (actor_role IN ('supplier', 'admin', 'system'))
);

CREATE INDEX IF NOT EXISTS
    marketplace_supplier_payout_audit_supplier_created_idx
ON public.marketplace_supplier_payout_audit (supplier_id, created_at DESC);

CREATE INDEX IF NOT EXISTS
    marketplace_supplier_payout_audit_created_idx
ON public.marketplace_supplier_payout_audit (created_at DESC);

ALTER TABLE public.marketplace_supplier_international_payouts
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.marketplace_supplier_payout_audit
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.marketplace_supplier_international_payouts
    FROM anon, authenticated;

REVOKE ALL ON public.marketplace_supplier_payout_audit
    FROM anon, authenticated;

GRANT ALL ON public.marketplace_supplier_international_payouts
    TO service_role;

GRANT ALL ON public.marketplace_supplier_payout_audit
    TO service_role;
