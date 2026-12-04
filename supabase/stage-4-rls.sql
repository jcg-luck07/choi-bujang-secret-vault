BEGIN;

CREATE TEMP VIEW vault_notes_permission_snapshot AS
SELECT roles.role_name, privileges.privilege_type,
  has_table_privilege(roles.role_name, 'public.vault_notes', privileges.privilege_type) AS effective,
  EXISTS (
    SELECT 1 FROM information_schema.role_table_grants AS grants
    WHERE grants.table_schema = 'public' AND grants.table_name = 'vault_notes'
      AND grants.grantee = roles.role_name AND grants.privilege_type = privileges.privilege_type
  ) AS direct_grant
FROM (VALUES ('anon'), ('authenticated')) AS roles(role_name)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
  ('REFERENCES'), ('TRIGGER')) AS privileges(privilege_type);

CREATE TEMP TABLE vault_notes_permissions_before ON COMMIT DROP AS
SELECT * FROM vault_notes_permission_snapshot;

ALTER TABLE public.vault_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.vault_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vault_notes TO authenticated;
REVOKE ALL ON SEQUENCE public.vault_notes_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.vault_notes_id_seq TO authenticated;

DROP POLICY IF EXISTS vault_notes_select_own ON public.vault_notes;
DROP POLICY IF EXISTS vault_notes_insert_own ON public.vault_notes;
DROP POLICY IF EXISTS vault_notes_update_own ON public.vault_notes;
DROP POLICY IF EXISTS vault_notes_delete_own ON public.vault_notes;

CREATE POLICY vault_notes_select_own ON public.vault_notes
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY vault_notes_insert_own ON public.vault_notes
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = owner_id);
CREATE POLICY vault_notes_update_own ON public.vault_notes
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);
CREATE POLICY vault_notes_delete_own ON public.vault_notes
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = owner_id);

DO $$
BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'vault_notes') <> 4 THEN
    RAISE EXCEPTION 'Unexpected vault_notes policies. Review before changing permissions.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM vault_notes_permission_snapshot
    WHERE effective <> (role_name = 'authenticated' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
  ) THEN
    RAISE EXCEPTION 'Unexpected effective vault_notes grants. No permission changes saved.';
  END IF;
END
$$;

SELECT after.role_name, after.privilege_type,
  before.direct_grant AS before_direct, after.direct_grant AS after_direct,
  before.effective AS before_effective, after.effective AS after_effective
FROM vault_notes_permission_snapshot AS after
JOIN vault_notes_permissions_before AS before USING (role_name, privilege_type)
ORDER BY after.role_name, after.privilege_type;

DROP VIEW vault_notes_permission_snapshot;
COMMIT;
