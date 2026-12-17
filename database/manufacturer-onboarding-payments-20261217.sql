-- Samiz Tech Engineering Ltd
-- Manufacturer onboarding payment requests.
-- Local migration draft only. Review before applying through Supabase SQL Editor.
-- Fixed onboarding fee: NGN 250,000.
-- Payment does not approve a manufacturer or publish products.

BEGIN;

CREATE TABLE public.manufacturer_onboarding_payment_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    contact_enquiry_id uuid NOT NULL
        REFERENCES public.contact_enquiries(id)
        ON DELETE RESTRICT,

    customer_email text NOT NULL
        CHECK (
            customer_email = btrim(customer_email)
            AND char_length(customer_email) BETWEEN 5 AND 254
            AND customer_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
        ),

    amount_kobo bigint NOT NULL DEFAULT 25000000
        CHECK (amount_kobo = 25000000),

    currency text NOT NULL DEFAULT 'NGN'
        CHECK (currency = 'NGN'),

    agreed_scope text NOT NULL
        CHECK (char_length(btrim(agreed_scope)) BETWEEN 10 AND 3000),

    agreed_terms text NOT NULL
        CHECK (char_length(btrim(agreed_terms)) BETWEEN 10 AND 3000),

    agreement_confirmed_at timestamptz NOT NULL,

    payment_status text NOT NULL DEFAULT 'pending'
        CHECK (
            payment_status IN (
                'pending',
                'paid',
                'failed',
                'cancelled',
                'expired'
            )
        ),

    paystack_reference text NOT NULL UNIQUE
        CHECK (char_length(btrim(paystack_reference)) BETWEEN 8 AND 120),

    checkout_url text
        CHECK (
            checkout_url IS NULL
            OR checkout_url ~ '^https://checkout\.paystack\.com/'
        ),

    notification_status text NOT NULL DEFAULT 'pending'
        CHECK (
            notification_status IN ('pending', 'sent', 'failed')
        ),

    notification_sent_at timestamptz,

    CONSTRAINT manufacturer_onboarding_notification_sent_check
        CHECK (
            (
                notification_status = 'sent'
                AND notification_sent_at IS NOT NULL
            )
            OR
            (
                notification_status <> 'sent'
                AND notification_sent_at IS NULL
            )
        ),

    paystack_transaction_id bigint UNIQUE,

    paid_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT manufacturer_onboarding_paid_fields_check
        CHECK (
            (
                payment_status = 'paid'
                AND paystack_transaction_id IS NOT NULL
                AND paid_at IS NOT NULL
            )
            OR
            (
                payment_status <> 'paid'
                AND paystack_transaction_id IS NULL
                AND paid_at IS NULL
            )
        )
);

-- Prevent multiple active or completed payment requests for one enquiry.
-- A failed, cancelled or expired request may be replaced by a new request.
CREATE UNIQUE INDEX manufacturer_onboarding_one_active_request_idx
    ON public.manufacturer_onboarding_payment_requests (contact_enquiry_id)
    WHERE payment_status IN ('pending', 'paid');

CREATE INDEX manufacturer_onboarding_payment_status_created_idx
    ON public.manufacturer_onboarding_payment_requests
        (payment_status, created_at DESC);

ALTER TABLE public.manufacturer_onboarding_payment_requests
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.manufacturer_onboarding_payment_requests
    FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.manufacturer_onboarding_payment_requests
    TO service_role;

CREATE OR REPLACE FUNCTION public.set_manufacturer_onboarding_payment_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_manufacturer_onboarding_payment_updated_at()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS manufacturer_onboarding_payment_requests_set_updated_at
    ON public.manufacturer_onboarding_payment_requests;

CREATE TRIGGER manufacturer_onboarding_payment_requests_set_updated_at
    BEFORE UPDATE ON public.manufacturer_onboarding_payment_requests
    FOR EACH ROW
    EXECUTE FUNCTION public.set_manufacturer_onboarding_payment_updated_at();

COMMIT;