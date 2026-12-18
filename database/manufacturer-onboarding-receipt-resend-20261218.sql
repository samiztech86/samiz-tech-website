-- Explicitly claim an already-sent receipt for administrator-requested
-- regeneration and resend. The original receipt and payment details remain unchanged.

CREATE OR REPLACE FUNCTION public.claim_manufacturer_onboarding_receipt_resend(
    p_receipt_id uuid
)
RETURNS SETOF public.manufacturer_onboarding_receipts
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    UPDATE public.manufacturer_onboarding_receipts AS r
       SET email_status = 'sending',
           email_sent_at = NULL,
           email_claimed_at = now(),
           email_error = NULL,
           updated_at = now()
     WHERE r.id = p_receipt_id
       AND r.email_status = 'sent'
       AND r.email_sent_at IS NOT NULL
       AND EXISTS (
           SELECT 1
             FROM public.manufacturer_onboarding_payment_requests AS p
            WHERE p.id = r.payment_request_id
              AND p.payment_status = 'paid'
       )
    RETURNING r.*;
$$;

REVOKE ALL ON FUNCTION public.claim_manufacturer_onboarding_receipt_resend(uuid)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_manufacturer_onboarding_receipt_resend(uuid)
    TO service_role;
