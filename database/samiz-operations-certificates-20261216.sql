-- Samiz Operations: official project handover certificates.
-- Review before applying manually in Supabase.

BEGIN;

-- Private archive bucket. No public access policies are created.
INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'samiz-operations-certificates',
    'samiz-operations-certificates',
    false,
    10485760,
    ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf'];

CREATE TABLE IF NOT EXISTS public.operations_project_certificates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid NOT NULL UNIQUE
        REFERENCES public.operations_projects(id) ON DELETE RESTRICT,

    certificate_number text NOT NULL UNIQUE,

    project_reference text NOT NULL,
    project_title text NOT NULL,
    client_name text NOT NULL,
    client_email text,
    project_location text NOT NULL,
    project_scope text NOT NULL,

    handover_date timestamptz NOT NULL,
    issued_at timestamptz NOT NULL DEFAULT now(),

    issuer_name text NOT NULL DEFAULT 'Samiz Tech Engineering Ltd',
    signatory_name text NOT NULL DEFAULT 'Engr. Bode Samuel Ogidiolu',
    signatory_title text NOT NULL DEFAULT 'Managing Director',

    storage_bucket text NOT NULL DEFAULT 'samiz-operations-certificates'
        CHECK (storage_bucket = 'samiz-operations-certificates'),

    storage_path text NOT NULL UNIQUE,
    pdf_sha256 text NOT NULL
        CHECK (pdf_sha256 ~ '^[a-f0-9]{64}$'),

    verification_token_hash text NOT NULL UNIQUE
        CHECK (verification_token_hash ~ '^[a-f0-9]{64}$'),

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_certificate_number_length
        CHECK (char_length(btrim(certificate_number)) BETWEEN 8 AND 160),

    CONSTRAINT operations_certificate_project_reference_length
        CHECK (char_length(btrim(project_reference)) BETWEEN 3 AND 60),

    CONSTRAINT operations_certificate_client_name_length
        CHECK (char_length(btrim(client_name)) BETWEEN 2 AND 160),

    CONSTRAINT operations_certificate_title_length
        CHECK (char_length(btrim(project_title)) BETWEEN 3 AND 180),

    CONSTRAINT operations_certificate_location_length
        CHECK (char_length(btrim(project_location)) BETWEEN 3 AND 300),

    CONSTRAINT operations_certificate_scope_length
        CHECK (char_length(btrim(project_scope)) BETWEEN 10 AND 10000),

    CONSTRAINT operations_certificate_storage_path_length
        CHECK (char_length(btrim(storage_path)) BETWEEN 1 AND 500)
);

CREATE INDEX IF NOT EXISTS operations_certificates_issued_idx
    ON public.operations_project_certificates (issued_at DESC);

ALTER TABLE public.operations_project_certificates
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.operations_project_certificates
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON TABLE public.operations_project_certificates
    TO service_role;

-- Certificate records are permanent issuance records.
CREATE OR REPLACE FUNCTION public.prevent_operations_certificate_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    RAISE EXCEPTION 'ISSUED_PROJECT_CERTIFICATES_ARE_IMMUTABLE';
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_operations_certificate_mutation()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS operations_project_certificates_immutable
    ON public.operations_project_certificates;

CREATE TRIGGER operations_project_certificates_immutable
    BEFORE UPDATE OR DELETE
    ON public.operations_project_certificates
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_operations_certificate_mutation();


-- A certificate may only be inserted after verified final handover.
CREATE OR REPLACE FUNCTION public.validate_operations_certificate_issue()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.operations_projects p
        WHERE p.id = NEW.project_id
          AND p.status = 'handed_over'
          AND p.handed_over_at IS NOT NULL
          AND p.project_reference = NEW.project_reference
          AND p.project_title = NEW.project_title
          AND p.client_name = NEW.client_name
          AND p.client_email IS NOT DISTINCT FROM NEW.client_email
          AND p.project_location = NEW.project_location
          AND p.project_scope = NEW.project_scope
          AND p.handed_over_at IS NOT DISTINCT FROM NEW.handover_date
    ) THEN
        RAISE EXCEPTION 'CERTIFICATE_REQUIRES_VERIFIED_FINAL_HANDOVER';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_operations_certificate_issue()
    FROM PUBLIC, anon, authenticated;

CREATE TRIGGER operations_certificate_issue_guard
    BEFORE INSERT
    ON public.operations_project_certificates
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_operations_certificate_issue();


-- Collision-safe certificate numbering. The sequence is global and never resets.
CREATE SEQUENCE IF NOT EXISTS public.operations_project_certificate_number_seq
    AS bigint
    START WITH 1
    INCREMENT BY 1
    NO CYCLE;

REVOKE ALL ON SEQUENCE public.operations_project_certificate_number_seq
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.next_operations_certificate_number()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        'STE-CERT-' ||
        to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYY') ||
        '-' ||
        lpad(
            nextval('public.operations_project_certificate_number_seq')::text,
            6,
            '0'
        );
$function$;

REVOKE ALL ON FUNCTION public.next_operations_certificate_number()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.next_operations_certificate_number()
    TO service_role;
COMMIT;
