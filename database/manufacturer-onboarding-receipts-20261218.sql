-- Manufacturer onboarding payment receipts.
-- A receipt is created only for a server-verified paid payment request.

CREATE TABLE IF NOT EXISTS public.manufacturer_onboarding_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    payment_request_id uuid NOT NULL UNIQUE
        REFERENCES public.manufacturer_onboarding_payment_requests(id)
        ON DELETE RESTRICT,

    receipt_number text NOT NULL UNIQUE,

    company_name text NOT NULL
        CHECK (length(trim(company_name)) > 0),

    customer_name text NOT NULL
        CHECK (length(trim(customer_name)) > 0),

    customer_email text NOT NULL
        CHECK (customer_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),

    amount_kobo bigint NOT NULL DEFAULT 25000000
        CHECK (amount_kobo = 25000000),

    currency text NOT NULL DEFAULT 'NGN'
        CHECK (currency = 'NGN'),

    payment_method text NOT NULL DEFAULT 'Paystack'
        CHECK (payment_method = 'Paystack'),

    paystack_reference text NOT NULL UNIQUE,
    paystack_transaction_id bigint NOT NULL UNIQUE,
    paid_at timestamptz NOT NULL,

    description text NOT NULL DEFAULT 'Manufacturer onboarding fee',

    email_status text NOT NULL DEFAULT 'pending'
        CHECK (email_status IN ('pending', 'sending', 'sent', 'failed')),

    email_claimed_at timestamptz,
    email_sent_at timestamptz,
    email_error text,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT manufacturer_receipt_email_sent_check
        CHECK (
            (email_status = 'sent' AND email_sent_at IS NOT NULL)
            OR
            (email_status <> 'sent' AND email_sent_at IS NULL)
        )
);

CREATE INDEX IF NOT EXISTS manufacturer_receipts_email_retry_idx
    ON public.manufacturer_onboarding_receipts(email_status, email_claimed_at)
    WHERE email_status IN ('pending', 'failed', 'sending');

ALTER TABLE public.manufacturer_onboarding_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.manufacturer_onboarding_receipts
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
    ON TABLE public.manufacturer_onboarding_receipts
    TO service_role;

-- Creates or retrieves the single receipt for a verified paid request.
-- Company and recipient details are snapshotted from the original enquiry
-- and payment request, not supplied by a public client.
CREATE OR REPLACE FUNCTION public.create_manufacturer_onboarding_receipt(
    p_payment_request_id uuid
)
RETURNS SETOF public.manufacturer_onboarding_receipts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_payment public.manufacturer_onboarding_payment_requests%ROWTYPE;
    v_enquiry public.contact_enquiries%ROWTYPE;
    v_receipt_number text;
BEGIN
    SELECT *
      INTO v_payment
      FROM public.manufacturer_onboarding_payment_requests
     WHERE id = p_payment_request_id
     FOR SHARE;

    IF NOT FOUND OR v_payment.payment_status <> 'paid' THEN
        RAISE EXCEPTION 'A verified paid payment request is required.';
    END IF;

    IF v_payment.paystack_transaction_id IS NULL
       OR v_payment.paystack_transaction_id <= 0
       OR v_payment.paystack_reference IS NULL
       OR NULLIF(trim(v_payment.paystack_reference), '') IS NULL
       OR v_payment.paid_at IS NULL
       OR v_payment.currency <> 'NGN'
       OR v_payment.amount_kobo <> 25000000 THEN
        RAISE EXCEPTION 'The payment request does not meet receipt requirements.';
    END IF;

    SELECT *
      INTO v_enquiry
      FROM public.contact_enquiries
     WHERE id = v_payment.contact_enquiry_id;

    IF NOT FOUND
       OR NULLIF(trim(v_enquiry.company), '') IS NULL
       OR NULLIF(trim(v_enquiry.full_name), '') IS NULL
       OR NULLIF(trim(v_payment.customer_email), '') IS NULL
       OR trim(v_payment.customer_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
        RAISE EXCEPTION 'The manufacturer enquiry is missing required company or customer details.';
    END IF;

    v_receipt_number :=
        'SAMIZ-MFR-RCP-' ||
        to_char(v_payment.paid_at AT TIME ZONE 'Africa/Lagos', 'YYYYMMDD') ||
        '-' ||
        upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.manufacturer_onboarding_receipts (
        payment_request_id,
        receipt_number,
        company_name,
        customer_name,
        customer_email,
        amount_kobo,
        currency,
        payment_method,
        paystack_reference,
        paystack_transaction_id,
        paid_at,
        description
    )
    VALUES (
        v_payment.id,
        v_receipt_number,
        trim(v_enquiry.company),
        trim(v_enquiry.full_name),
        lower(trim(v_payment.customer_email)),
        v_payment.amount_kobo,
        v_payment.currency,
        'Paystack',
        v_payment.paystack_reference,
        v_payment.paystack_transaction_id,
        v_payment.paid_at,
        'Manufacturer onboarding fee'
    )
    ON CONFLICT (payment_request_id) DO NOTHING;

    RETURN QUERY
    SELECT *
      FROM public.manufacturer_onboarding_receipts
     WHERE payment_request_id = p_payment_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_manufacturer_onboarding_receipt(uuid)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_manufacturer_onboarding_receipt(uuid)
    TO service_role;

-- Atomically claims an email delivery attempt.
-- A stale sending claim can be recovered after ten minutes.
CREATE OR REPLACE FUNCTION public.claim_manufacturer_onboarding_receipt_email(
    p_receipt_id uuid
)
RETURNS SETOF public.manufacturer_onboarding_receipts
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    UPDATE public.manufacturer_onboarding_receipts
       SET email_status = 'sending',
           email_claimed_at = now(),
           email_error = NULL,
           updated_at = now()
     WHERE id = p_receipt_id
       AND email_sent_at IS NULL
       AND (
           email_status IN ('pending', 'failed')
           OR (
               email_status = 'sending'
               AND (
                    email_claimed_at IS NULL
                    OR email_claimed_at < now() - interval '10 minutes'
                )
           )
       )
    RETURNING *;
$$;

REVOKE ALL ON FUNCTION public.claim_manufacturer_onboarding_receipt_email(uuid)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_manufacturer_onboarding_receipt_email(uuid)
    TO service_role;

COMMENT ON TABLE public.manufacturer_onboarding_receipts IS
    'Server-generated receipts for verified Samiz manufacturer onboarding payments. A receipt confirms payment only; it does not signify onboarding completion or product approval.';
