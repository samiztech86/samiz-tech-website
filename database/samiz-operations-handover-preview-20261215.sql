CREATE OR REPLACE FUNCTION public.get_operations_handover_preview(
  p_token_hash text
)
RETURNS TABLE (
  request_id uuid,
  recipient_name text,
  recipient_email text,
  expires_at timestamptz,
  project_reference text,
  project_title text,
  project_location text,
  project_scope text,
  client_name text,
  client_company text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_token_hash IS NULL
     OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    h.id,
    h.recipient_name,
    h.recipient_email,
    h.expires_at,
    p.project_reference,
    p.project_title,
    p.project_location,
    p.project_scope,
    p.client_name,
    p.client_company
  FROM public.operations_handover_requests AS h
  JOIN public.operations_projects AS p
    ON p.id = h.project_id
  WHERE h.token_hash = p_token_hash
    AND h.status = 'pending'
    AND h.revoked_at IS NULL
    AND h.expires_at > pg_catalog.now()
    AND p.status = 'handover_requested'
  LIMIT 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_operations_handover_preview(text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_operations_handover_preview(text)
  TO service_role;