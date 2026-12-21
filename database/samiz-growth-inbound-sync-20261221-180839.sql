-- Samiz Growth Engine: AI-free inbound synchronisation
-- Sources: contact_enquiries and marketplace_quote_requests.
-- This migration will be reviewed before application.

BEGIN;

-- Source mapping will provide durable, source-specific idempotency.
CREATE TABLE IF NOT EXISTS public.growth_inbound_sources (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type text NOT NULL,
    source_record_id uuid NOT NULL,
    job_id uuid,
    prospect_id uuid,
    opportunity_id uuid,
    processing_status text NOT NULL DEFAULT 'queued',
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    imported_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT growth_inbound_sources_type_check
        CHECK (source_type IN ('contact_enquiry', 'marketplace_quote_request')),

    CONSTRAINT growth_inbound_sources_status_check
        CHECK (processing_status IN (
            'queued', 'processing', 'completed', 'failed', 'ignored'
        )),

    CONSTRAINT growth_inbound_sources_attempts_check
        CHECK (attempts >= 0),

    CONSTRAINT growth_inbound_sources_source_unique
        UNIQUE (source_type, source_record_id),

    CONSTRAINT growth_inbound_sources_prospect_fk
        FOREIGN KEY (prospect_id)
        REFERENCES public.growth_prospects(id)
        ON DELETE SET NULL,

    CONSTRAINT growth_inbound_sources_opportunity_fk
        FOREIGN KEY (opportunity_id)
        REFERENCES public.growth_opportunities(id)
        ON DELETE SET NULL,

    CONSTRAINT growth_inbound_sources_job_fk
        FOREIGN KEY (job_id)
        REFERENCES public.growth_jobs(id)
        ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS growth_inbound_sources_status_idx
    ON public.growth_inbound_sources (processing_status, created_at DESC);

CREATE INDEX IF NOT EXISTS growth_inbound_sources_prospect_idx
    ON public.growth_inbound_sources (prospect_id)
    WHERE prospect_id IS NOT NULL;

ALTER TABLE public.growth_inbound_sources ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.growth_inbound_sources FROM anon, authenticated;
GRANT ALL ON public.growth_inbound_sources TO service_role;


-- Queue one idempotent job for each newly submitted inbound record.
CREATE OR REPLACE FUNCTION public.queue_growth_inbound_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_source_type text;
    v_mapping_id uuid;
    v_job_id uuid;
    v_idempotency_key text;
BEGIN
    CASE TG_TABLE_NAME
        WHEN 'contact_enquiries' THEN
            v_source_type := 'contact_enquiry';
        WHEN 'marketplace_quote_requests' THEN
            v_source_type := 'marketplace_quote_request';
        ELSE
            RAISE EXCEPTION 'Unsupported inbound source table: %', TG_TABLE_NAME;
    END CASE;

    v_idempotency_key :=
        'inbound_sync:' || v_source_type || ':' || NEW.id::text;

    INSERT INTO public.growth_inbound_sources (
        source_type,
        source_record_id,
        processing_status
    )
    VALUES (
        v_source_type,
        NEW.id,
        'queued'
    )
    ON CONFLICT (source_type, source_record_id) DO NOTHING
    RETURNING id INTO v_mapping_id;

    -- An existing mapping means this source record was already queued.
    IF v_mapping_id IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.growth_jobs (
        job_type,
        status,
        priority,
        payload,
        idempotency_key
    )
    VALUES (
        'inbound_sync',
        'queued',
        50,
        jsonb_build_object(
            'scope', 'Nigeria',
            'source_type', v_source_type,
            'source_record_id', NEW.id::text
        ),
        v_idempotency_key
    )
    ON CONFLICT (idempotency_key)
        WHERE idempotency_key IS NOT NULL
    DO NOTHING
    RETURNING id INTO v_job_id;

    -- Recover an existing job if its idempotency key already exists.
    IF v_job_id IS NULL THEN
        SELECT id
        INTO v_job_id
        FROM public.growth_jobs
        WHERE idempotency_key = v_idempotency_key;
    END IF;

    IF v_job_id IS NULL THEN
        RAISE EXCEPTION 'Could not create or locate inbound sync job';
    END IF;

    UPDATE public.growth_inbound_sources
    SET
        job_id = v_job_id,
        updated_at = now()
    WHERE id = v_mapping_id;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.queue_growth_inbound_sync()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.queue_growth_inbound_sync()
    TO service_role;

DROP TRIGGER IF EXISTS contact_enquiries_growth_inbound_sync
    ON public.contact_enquiries;

CREATE TRIGGER contact_enquiries_growth_inbound_sync
AFTER INSERT ON public.contact_enquiries
FOR EACH ROW
EXECUTE FUNCTION public.queue_growth_inbound_sync();

DROP TRIGGER IF EXISTS marketplace_quote_requests_growth_inbound_sync
    ON public.marketplace_quote_requests;

CREATE TRIGGER marketplace_quote_requests_growth_inbound_sync
AFTER INSERT ON public.marketplace_quote_requests
FOR EACH ROW
EXECUTE FUNCTION public.queue_growth_inbound_sync();

COMMIT;
