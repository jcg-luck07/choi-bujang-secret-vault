BEGIN;
CREATE TABLE IF NOT EXISTS public.vault_device_approvals (
  device_id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  session_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, session_id)
);
ALTER TABLE public.vault_device_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.vault_device_approvals FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.vault_device_approvals TO service_role;
GRANT INSERT (device_id, owner_id, session_id) ON TABLE public.vault_device_approvals TO service_role;
COMMIT;
