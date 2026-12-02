-- Samiz Marketplace: Explicit supplier payout-method routing
-- Forward-only migration. Existing Paystack configuration is preserved.

BEGIN;

-- 1. Add an explicit administrator-controlled payout method.
ALTER TABLE public.marketplace_supplier_profiles
    ADD COLUMN IF NOT EXISTS payout_method text
    NOT NULL DEFAULT 'not_configured';

-- 2. Preserve the existing Nigerian Paystack route for suppliers
-- whose existing payout setup is already active.
UPDATE public.marketplace_supplier_profiles
SET payout_method = 'paystack_subaccount'
WHERE payout_method = 'not_configured'
  AND payout_status = 'active'
  AND payout_subaccount_code IS NOT NULL
  AND btrim(payout_subaccount_code) <> '';

-- 3. Restrict payout method values.
ALTER TABLE public.marketplace_supplier_profiles
    DROP CONSTRAINT IF EXISTS marketplace_supplier_profiles_payout_method_check;

ALTER TABLE public.marketplace_supplier_profiles
    ADD CONSTRAINT marketplace_supplier_profiles_payout_method_check
    CHECK (
        payout_method IN (
            'not_configured',
            'paystack_subaccount',
            'international_bank'
        )
    );

-- 4. Permit payout-method changes in the dedicated payout audit log.
ALTER TABLE public.marketplace_supplier_payout_audit
    DROP CONSTRAINT IF EXISTS marketplace_supplier_payout_audit_event_check;

ALTER TABLE public.marketplace_supplier_payout_audit
    ADD CONSTRAINT marketplace_supplier_payout_audit_event_check
    CHECK (
        event_type IN (
            'details_submitted',
            'details_updated',
            'details_reviewed',
            'details_approved',
            'details_rejected',
            'details_disabled',
            'details_accessed',
            'payout_method_changed'
        )
    );

COMMIT;