BEGIN;

CREATE TEMP VIEW vault_notes_access AS
SELECT roles.role_name, privileges.privilege_type,
  has_table_privilege(roles.role_name, 'public.vault_notes', privileges.privilege_type) AS effective,
  EXISTS (
    SELECT 1 FROM information_schema.role_table_grants AS grants
    WHERE grants.table_schema = 'public' AND grants.table_name = 'vault_notes'
      AND grants.grantee = roles.role_name AND grants.privilege_type = privileges.privilege_type
  ) AS direct_grant
FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(role_name)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
  ('REFERENCES'), ('TRIGGER')) AS privileges(privilege_type);

CREATE TEMP TABLE vault_notes_access_before ON COMMIT DROP AS
SELECT * FROM vault_notes_access;

REVOKE ALL ON TABLE public.vault_notes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.vault_notes_id_seq FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM vault_notes_access
    WHERE (role_name IN ('anon', 'authenticated') AND effective)
       OR (role_name = 'service_role' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE') AND NOT effective)
  ) OR NOT has_sequence_privilege('service_role', 'public.vault_notes_id_seq', 'USAGE')
    OR has_sequence_privilege('anon', 'public.vault_notes_id_seq', 'USAGE, SELECT, UPDATE')
    OR has_sequence_privilege('authenticated', 'public.vault_notes_id_seq', 'USAGE, SELECT, UPDATE') THEN
    RAISE EXCEPTION 'Unexpected effective permissions. No permission changes saved.';
  END IF;
END
$$;

SELECT current_access.role_name, current_access.privilege_type,
  coalesce(previous.direct_grant, false) AS before_direct,
  current_access.direct_grant AS after_direct,
  previous.effective AS before_effective, current_access.effective AS after_effective
FROM vault_notes_access AS current_access
JOIN vault_notes_access_before AS previous USING (role_name, privilege_type)
ORDER BY current_access.role_name, current_access.privilege_type;

DROP VIEW vault_notes_access;
COMMIT;
