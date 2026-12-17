-- Samiz Operations: durable certificate email delivery state.
-- Apply only after reviewing this migration alongside the certificate migration.

BEGIN;

CREATE TABLE IF NOT EXISTS public.operations_certificate_email_deliveries (
    certificate_id uuid PRIMARY KEY
        REFERENCES public.operations_project_certificates(id) ON DELETE RESTRICT,

    project_id uuid NOT NULL
        REFERENCES public.operations_projects(id) ON DELETE RESTRICT,

    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'unknown')),

    attempt_count integer NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),

    claim_token uuid,
    claimed_at timestamptz,
    last_attempt_at timestamptz,
    sent_at timestamptz,

    provider_message_id text,
    last_error text,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_certificate_email_sent_state
        CHECK (
            (status = 'sent' AND sent_at IS NOT NULL)
            OR
            (status <> 'sent' AND sent_at IS NULL)
        ),

    CONSTRAINT operations_certificate_email_sending_claim
        CHECK (
            (status = 'sending' AND claimed_at IS NOT NULL AND claim_token IS NOT NULL)
            OR
            (status <> 'sending' AND claimed_at IS NULL AND claim_token IS NULL)
        )
);

ALTER TABLE public.operations_certificate_email_deliveries
    ADD COLUMN IF NOT EXISTS claim_token uuid;

CREATE INDEX IF NOT EXISTS operations_certificate_email_project_idx
    ON public.operations_certificate_email_deliveries (project_id);

ALTER TABLE public.operations_certificate_email_deliveries
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.operations_certificate_email_deliveries
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.operations_certificate_email_deliveries
    TO service_role;


-- Claim returns a unique token for this specific attempt.
-- Stale claims become unknown and are never automatically retried.
CREATE OR REPLACE FUNCTION public.claim_operations_certificate_email(
    p_certificate_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_project_id uuid;
    v_status text;
    v_claimed_at timestamptz;
    v_claim_token uuid;
BEGIN
    SELECT c.project_id
    INTO v_project_id
    FROM public.operations_project_certificates c
    WHERE c.id = p_certificate_id;

    IF v_project_id IS NULL THEN
        RAISE EXCEPTION 'CERTIFICATE_NOT_FOUND';
    END IF;

    INSERT INTO public.operations_certificate_email_deliveries (
        certificate_id,
        project_id,
        status
    )
    VALUES (
        p_certificate_id,
        v_project_id,
        'pending'
    )
    ON CONFLICT (certificate_id) DO NOTHING;

    SELECT d.status, d.claimed_at
    INTO v_status, v_claimed_at
    FROM public.operations_certificate_email_deliveries d
    WHERE d.certificate_id = p_certificate_id
    FOR UPDATE;

    IF v_status = 'sending' THEN
        IF v_claimed_at < now() - interval '15 minutes' THEN
            UPDATE public.operations_certificate_email_deliveries
            SET
                status = 'unknown',
                claimed_at = NULL,
                claim_token = NULL,
                last_error = 'Send attempt exceeded the claim timeout; provider outcome requires reconciliation.',
                updated_at = now()
            WHERE certificate_id = p_certificate_id;
        END IF;

        RETURN NULL;
    END IF;

    IF v_status NOT IN ('pending', 'failed') THEN
        RETURN NULL;
    END IF;

    v_claim_token := gen_random_uuid();

    UPDATE public.operations_certificate_email_deliveries
    SET
        status = 'sending',
        attempt_count = attempt_count + 1,
        claim_token = v_claim_token,
        claimed_at = now(),
        last_attempt_at = now(),
        sent_at = NULL,
        provider_message_id = NULL,
        last_error = NULL,
        updated_at = now()
    WHERE certificate_id = p_certificate_id;

    RETURN v_claim_token;
END;
$function$;


-- Only the worker holding the current claim token can finalize an attempt.
CREATE OR REPLACE FUNCTION public.finish_operations_certificate_email(
    p_certificate_id uuid,
    p_claim_token uuid,
    p_status text,
    p_provider_message_id text DEFAULT NULL,
    p_error text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF p_status IS NULL OR p_status NOT IN ('sent', 'failed', 'unknown') THEN
        RAISE EXCEPTION 'INVALID_CERTIFICATE_EMAIL_STATUS';
    END IF;

    UPDATE public.operations_certificate_email_deliveries
    SET
        status = p_status,
        claimed_at = NULL,
        claim_token = NULL,
        sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE NULL END,
        provider_message_id = CASE
            WHEN p_status = 'sent' THEN p_provider_message_id
            ELSE provider_message_id
        END,
        last_error = CASE
            WHEN p_status = 'sent' THEN NULL
            ELSE left(coalesce(p_error, 'Email delivery outcome requires review.'), 1000)
        END,
        updated_at = now()
    WHERE certificate_id = p_certificate_id
      AND status = 'sending'
      AND claim_token = p_claim_token;

    RETURN FOUND;
END;
$function$;


REVOKE ALL ON FUNCTION public.claim_operations_certificate_email(uuid)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.finish_operations_certificate_email(uuid, uuid, text, text, text)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_operations_certificate_email(uuid)
    TO service_role;

GRANT EXECUTE ON FUNCTION public.finish_operations_certificate_email(uuid, uuid, text, text, text)
    TO service_role;

COMMIT;
