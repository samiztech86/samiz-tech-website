BEGIN;

ALTER TABLE public.manufacturer_onboarding_payment_requests
    ADD COLUMN IF NOT EXISTS notification_claimed_at timestamptz;

ALTER TABLE public.manufacturer_onboarding_payment_requests
    DROP CONSTRAINT IF EXISTS manufacturer_onboarding_payment_reque_notification_status_check;

ALTER TABLE public.manufacturer_onboarding_payment_requests
    DROP CONSTRAINT IF EXISTS manufacturer_onboarding_payment_requests_notification_status_ch;

ALTER TABLE public.manufacturer_onboarding_payment_requests
    DROP CONSTRAINT IF EXISTS manufacturer_onboarding_notification_sent_check;

ALTER TABLE public.manufacturer_onboarding_payment_requests
    ADD CONSTRAINT manufacturer_onboarding_payment_requests_notification_status_check
    CHECK (
        notification_status IN ('pending', 'sending', 'sent', 'failed')
    );

ALTER TABLE public.manufacturer_onboarding_payment_requests
    ADD CONSTRAINT manufacturer_onboarding_notification_sent_check
    CHECK (
        (
            notification_status = 'sent'
            AND notification_sent_at IS NOT NULL
            AND notification_claimed_at IS NULL
        )
        OR
        (
            notification_status = 'sending'
            AND notification_sent_at IS NULL
            AND notification_claimed_at IS NOT NULL
        )
        OR
        (
            notification_status IN ('pending', 'failed')
            AND notification_sent_at IS NULL
            AND notification_claimed_at IS NULL
        )
    );

CREATE OR REPLACE FUNCTION public.claim_manufacturer_onboarding_payment_notification(
    p_payment_request_id uuid
)
RETURNS TABLE (
    id uuid,
    claimed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    RETURN QUERY
    UPDATE public.manufacturer_onboarding_payment_requests AS request
    SET
        notification_status = 'sending',
        notification_claimed_at = pg_catalog.clock_timestamp(),
        notification_sent_at = NULL,
        updated_at = pg_catalog.clock_timestamp()
    WHERE request.id = p_payment_request_id
      AND request.payment_status = 'pending'
      AND request.checkout_url IS NOT NULL
      AND (
          request.notification_status IN ('pending', 'failed')
          OR (
              request.notification_status = 'sending'
              AND request.notification_claimed_at
                  < pg_catalog.clock_timestamp() - INTERVAL '10 minutes'
          )
      )
    RETURNING
        request.id,
        request.notification_claimed_at;
END;
$function$;

REVOKE ALL ON FUNCTION
    public.claim_manufacturer_onboarding_payment_notification(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.claim_manufacturer_onboarding_payment_notification(uuid)
TO service_role;

COMMIT;
