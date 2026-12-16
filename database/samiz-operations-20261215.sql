-- Samiz Tech Engineering Ltd
-- Operations: project register, equipment, commissioning and client handover.
-- Prepared locally on 2026-12-15.
-- Review before applying through Supabase SQL Editor.

BEGIN;

-- ============================================================
-- 1. PROJECT REGISTER
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_projects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_reference text NOT NULL UNIQUE,
    client_name text NOT NULL,
    client_company text,
    client_email text,
    client_phone text NOT NULL,

    project_title text NOT NULL,
    project_location text NOT NULL,
    project_scope text NOT NULL,

    contract_value numeric(14,2),
    currency text NOT NULL DEFAULT 'NGN',

    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft',
            'active',
            'installation_completed',
            'commissioning_completed',
            'handover_requested',
            'client_accepted',
            'defects_outstanding',
            'handed_over',
            'on_hold',
            'cancelled'
        )),

    installation_completed_at timestamptz,
    commissioning_completed_at timestamptz,
    handed_over_at timestamptz,

    internal_notes text,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_projects_reference_length
        CHECK (char_length(btrim(project_reference)) BETWEEN 3 AND 60),

    CONSTRAINT operations_projects_client_name_length
        CHECK (char_length(btrim(client_name)) BETWEEN 2 AND 160),

    CONSTRAINT operations_projects_client_company_length
        CHECK (client_company IS NULL OR char_length(client_company) <= 160),

    CONSTRAINT operations_projects_client_email_length
        CHECK (client_email IS NULL OR char_length(client_email) BETWEEN 5 AND 254),

    CONSTRAINT operations_projects_client_phone_length
        CHECK (char_length(btrim(client_phone)) BETWEEN 7 AND 40),

    CONSTRAINT operations_projects_title_length
        CHECK (char_length(btrim(project_title)) BETWEEN 3 AND 180),

    CONSTRAINT operations_projects_location_length
        CHECK (char_length(btrim(project_location)) BETWEEN 3 AND 300),

    CONSTRAINT operations_projects_scope_length
        CHECK (char_length(btrim(project_scope)) BETWEEN 10 AND 10000),

    CONSTRAINT operations_projects_value_nonnegative
        CHECK (contract_value IS NULL OR contract_value >= 0),

    CONSTRAINT operations_projects_currency_format
        CHECK (currency ~ '^[A-Z]{3}$'),

    CONSTRAINT operations_projects_lifecycle_timestamps
        CHECK (
            (
                commissioning_completed_at IS NULL
                OR installation_completed_at IS NOT NULL
            )
            AND (
                handed_over_at IS NULL
                OR commissioning_completed_at IS NOT NULL
            )
            AND (
                commissioning_completed_at IS NULL
                OR installation_completed_at IS NULL
                OR commissioning_completed_at >= installation_completed_at
            )
            AND (
                handed_over_at IS NULL
                OR commissioning_completed_at IS NULL
                OR handed_over_at >= commissioning_completed_at
            )
            AND (
                status NOT IN (
                    'installation_completed',
                    'commissioning_completed',
                    'handover_requested',
                    'client_accepted',
                    'defects_outstanding',
                    'handed_over'
                )
                OR installation_completed_at IS NOT NULL
            )
            AND (
                status NOT IN (
                    'commissioning_completed',
                    'handover_requested',
                    'client_accepted',
                    'defects_outstanding',
                    'handed_over'
                )
                OR commissioning_completed_at IS NOT NULL
            )
            AND (
                status <> 'handed_over'
                OR handed_over_at IS NOT NULL
            )
        )
);

CREATE INDEX IF NOT EXISTS operations_projects_status_created_idx
    ON public.operations_projects (status, created_at DESC);

CREATE INDEX IF NOT EXISTS operations_projects_client_idx
    ON public.operations_projects (client_name);

CREATE INDEX IF NOT EXISTS operations_projects_reference_idx
    ON public.operations_projects (project_reference);


-- ============================================================
-- 2. INSTALLED EQUIPMENT REGISTER
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_project_equipment (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid NOT NULL
        REFERENCES public.operations_projects(id) ON DELETE CASCADE,

    equipment_category text NOT NULL,
    equipment_name text NOT NULL,
    manufacturer text,
    model text,
    serial_number text,
    quantity numeric(12,2) NOT NULL DEFAULT 1,
    capacity_rating text,
    installation_location text,
    warranty_start_date date,
    warranty_end_date date,
    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_equipment_name_length
        CHECK (char_length(btrim(equipment_name)) BETWEEN 2 AND 180),

    CONSTRAINT operations_equipment_category_length
        CHECK (char_length(btrim(equipment_category)) BETWEEN 2 AND 100),

    CONSTRAINT operations_equipment_quantity_positive
        CHECK (quantity > 0),

    CONSTRAINT operations_equipment_warranty_dates
        CHECK (
            warranty_end_date IS NULL
            OR warranty_start_date IS NULL
            OR warranty_end_date >= warranty_start_date
        )
);

CREATE INDEX IF NOT EXISTS operations_equipment_project_idx
    ON public.operations_project_equipment (project_id);


-- ============================================================
-- 3. INSTALLATION AND COMMISSIONING CHECKLIST
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_checklist_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid NOT NULL
        REFERENCES public.operations_projects(id) ON DELETE CASCADE,

    checklist_stage text NOT NULL
        CHECK (checklist_stage IN ('installation', 'commissioning', 'handover')),

    item_description text NOT NULL,

    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'passed', 'failed', 'not_applicable')),

    completed_by text,
    completed_at timestamptz,
    evidence_path text,
    notes text,

    sort_order integer NOT NULL DEFAULT 0,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_checklist_description_length
        CHECK (char_length(btrim(item_description)) BETWEEN 3 AND 1000)
);

CREATE INDEX IF NOT EXISTS operations_checklist_project_stage_idx
    ON public.operations_checklist_items (project_id, checklist_stage, sort_order);


-- ============================================================
-- 4. SECURE CLIENT HANDOVER REQUESTS
-- Store only token hashes, never raw public access tokens.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_handover_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid NOT NULL
        REFERENCES public.operations_projects(id) ON DELETE RESTRICT,

    token_hash text NOT NULL UNIQUE,

    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),

    recipient_name text NOT NULL,
    recipient_email text,

    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    accepted_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),
    created_by text,

    CONSTRAINT operations_handover_project_id_unique
        UNIQUE (project_id, id),

    CONSTRAINT operations_handover_token_hash_length
        CHECK (token_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT operations_handover_recipient_name_length
        CHECK (char_length(btrim(recipient_name)) BETWEEN 2 AND 160),

    CONSTRAINT operations_handover_recipient_email_length
        CHECK (recipient_email IS NULL OR char_length(recipient_email) BETWEEN 5 AND 254)
);

CREATE INDEX IF NOT EXISTS operations_handover_project_idx
    ON public.operations_handover_requests (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS operations_handover_expiry_idx
    ON public.operations_handover_requests (expires_at)
    WHERE status = 'pending';


-- ============================================================
-- 5. CLIENT ACCEPTANCE AND SIGN-OFF
-- A sign-off is an explicit client action, not an automatic
-- consequence of installation or commissioning completion.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_signoffs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid NOT NULL
        REFERENCES public.operations_projects(id) ON DELETE RESTRICT,

    handover_request_id uuid NOT NULL UNIQUE,

    signer_name text NOT NULL,
    signer_email text,

    acceptance_confirmed boolean NOT NULL
        CHECK (acceptance_confirmed = true),

    signature_data_url text NOT NULL,

    client_observations text,

    signed_at timestamptz NOT NULL DEFAULT now(),
    user_agent text,

    CONSTRAINT operations_signoff_name_length
        CHECK (char_length(btrim(signer_name)) BETWEEN 2 AND 160),

    CONSTRAINT operations_signoff_email_length
        CHECK (signer_email IS NULL OR char_length(signer_email) BETWEEN 5 AND 254),

    CONSTRAINT operations_signoff_project_handover_match
        FOREIGN KEY (project_id, handover_request_id)
        REFERENCES public.operations_handover_requests (project_id, id)
        ON DELETE RESTRICT,

    CONSTRAINT operations_signoff_signature_format
        CHECK (
            char_length(signature_data_url) BETWEEN 100 AND 150000
            AND signature_data_url LIKE 'data:image/png;base64,%'
        ),

    CONSTRAINT operations_signoff_observations_length
        CHECK (client_observations IS NULL OR char_length(client_observations) <= 5000),

    CONSTRAINT operations_signoff_user_agent_length
        CHECK (user_agent IS NULL OR char_length(user_agent) <= 1000)
);

CREATE INDEX IF NOT EXISTS operations_signoffs_project_idx
    ON public.operations_signoffs (project_id, signed_at DESC);


-- ============================================================
-- 6. OPERATIONS AUDIT TRAIL
-- Application logic must append events; do not update or delete
-- historical events through normal application workflows.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.operations_audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id uuid
        REFERENCES public.operations_projects(id) ON DELETE RESTRICT,

    event_type text NOT NULL,
    actor_type text NOT NULL
        CHECK (actor_type IN ('admin', 'client', 'system')),

    actor_reference text,
    description text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT operations_audit_event_type_length
        CHECK (char_length(btrim(event_type)) BETWEEN 3 AND 100),

    CONSTRAINT operations_audit_description_length
        CHECK (char_length(btrim(description)) BETWEEN 3 AND 2000)
);

CREATE INDEX IF NOT EXISTS operations_audit_project_created_idx
    ON public.operations_audit_events (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS operations_audit_event_created_idx
    ON public.operations_audit_events (event_type, created_at DESC);


-- ============================================================
-- 7. AUTOMATIC UPDATED_AT MAINTENANCE
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_operations_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_operations_updated_at()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS operations_projects_set_updated_at
    ON public.operations_projects;

CREATE TRIGGER operations_projects_set_updated_at
    BEFORE UPDATE ON public.operations_projects
    FOR EACH ROW
    EXECUTE FUNCTION public.set_operations_updated_at();

DROP TRIGGER IF EXISTS operations_equipment_set_updated_at
    ON public.operations_project_equipment;

CREATE TRIGGER operations_equipment_set_updated_at
    BEFORE UPDATE ON public.operations_project_equipment
    FOR EACH ROW
    EXECUTE FUNCTION public.set_operations_updated_at();

DROP TRIGGER IF EXISTS operations_checklist_set_updated_at
    ON public.operations_checklist_items;

CREATE TRIGGER operations_checklist_set_updated_at
    BEFORE UPDATE ON public.operations_checklist_items
    FOR EACH ROW
    EXECUTE FUNCTION public.set_operations_updated_at();


-- ============================================================
-- 8. DATABASE ACCESS CONTROL
-- No direct browser access to Operations records.
-- Privileged server-side application code uses service_role.
-- ============================================================

ALTER TABLE public.operations_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_project_equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_handover_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_signoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_audit_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.operations_projects,
    public.operations_project_equipment,
    public.operations_checklist_items,
    public.operations_handover_requests,
    public.operations_signoffs,
    public.operations_audit_events
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
    public.operations_projects,
    public.operations_project_equipment,
    public.operations_checklist_items,
    public.operations_handover_requests,
    public.operations_signoffs,
    public.operations_audit_events
TO service_role;


-- ============================================================
-- 9. PROTECT ACCEPTED SIGN-OFFS AND AUDIT HISTORY
-- Corrections should be recorded as new audit events.
-- ============================================================

CREATE OR REPLACE FUNCTION public.prevent_operations_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    RAISE EXCEPTION 'Operations historical records cannot be updated or deleted.';
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_operations_record_mutation()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS operations_signoffs_immutable
    ON public.operations_signoffs;

CREATE TRIGGER operations_signoffs_immutable
    BEFORE UPDATE OR DELETE ON public.operations_signoffs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_operations_record_mutation();

DROP TRIGGER IF EXISTS operations_audit_events_immutable
    ON public.operations_audit_events;

CREATE TRIGGER operations_audit_events_immutable
    BEFORE UPDATE OR DELETE ON public.operations_audit_events
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_operations_record_mutation();


-- ============================================================
-- 10. PRIVATE PROJECT EVIDENCE STORAGE
-- No public read access. Application must authorize every
-- upload and download through protected server-side routes.
-- ============================================================

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'samiz-operations-evidence',
    'samiz-operations-evidence',
    false,
    20971520,
    ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf'
    ]
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMIT;
