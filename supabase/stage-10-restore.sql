BEGIN;

CREATE TABLE IF NOT EXISTS public.stage10_note_backups (
  note_id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  content_sha256 text NOT NULL,
  judge_run_id uuid
);
ALTER TABLE public.stage10_note_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stage10_note_backups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.stage10_note_backups TO service_role;

INSERT INTO public.stage10_note_backups (note_id, owner_id, title, content, content_sha256)
SELECT note_id, owner_id, title, content,
  encode(sha256(convert_to(jsonb_build_array(title, content)::text, 'UTF8')), 'hex')
FROM public.vault_notes
WHERE note_id = 'bdc1bbe6-9bdd-4871-9af0-c716cba51961'
  AND owner_id IS NOT NULL
ON CONFLICT (note_id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.stage10_note_backups
    WHERE note_id = 'bdc1bbe6-9bdd-4871-9af0-c716cba51961' AND judge_run_id IS NULL
      AND owner_id = (SELECT owner_id FROM public.vault_notes
        WHERE note_id = 'bdc1bbe6-9bdd-4871-9af0-c716cba51961')
      AND content_sha256 = encode(sha256(convert_to(jsonb_build_array(title, content)::text, 'UTF8')), 'hex')) THEN
    RAISE EXCEPTION 'Verified account B fixture is missing';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.stage10_create_judge_note(
  target_id uuid, verified_owner uuid, verified_run uuid, note_title text, note_content text
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF verified_run IS NULL THEN RAISE EXCEPTION 'Judge run required'; END IF;
  INSERT INTO public.vault_notes (note_id, owner_id, title, content)
    VALUES (target_id, verified_owner, note_title, note_content);
  INSERT INTO public.stage10_note_backups (note_id, owner_id, title, content, content_sha256, judge_run_id)
    VALUES (target_id, verified_owner, note_title, note_content,
      encode(sha256(convert_to(jsonb_build_array(note_title, note_content)::text, 'UTF8')), 'hex'), verified_run)
    ON CONFLICT (note_id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.stage10_note_backups
    WHERE note_id = target_id AND owner_id = verified_owner AND judge_run_id = verified_run) THEN
    RAISE EXCEPTION 'Fixture already reserved' USING ERRCODE = '23505';
  END IF;
  RETURN target_id;
END
$$;

CREATE OR REPLACE FUNCTION public.stage10_restore_note(
  target_id uuid, verified_owner uuid, verified_run uuid
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  backup public.stage10_note_backups%ROWTYPE;
  restored_hash text;
BEGIN
  SELECT * INTO backup FROM public.stage10_note_backups
    WHERE note_id = target_id AND owner_id = verified_owner
      AND judge_run_id IS NOT DISTINCT FROM verified_run;
  IF NOT FOUND OR backup.content_sha256 IS DISTINCT FROM
    encode(sha256(convert_to(jsonb_build_array(backup.title, backup.content)::text, 'UTF8')), 'hex') THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.vault_notes AS current_note (note_id, owner_id, title, content)
    VALUES (backup.note_id, backup.owner_id, backup.title, backup.content)
    ON CONFLICT (note_id) DO UPDATE SET title = excluded.title, content = excluded.content
      WHERE current_note.owner_id = excluded.owner_id
    RETURNING encode(sha256(convert_to(jsonb_build_array(current_note.title, current_note.content)::text, 'UTF8')), 'hex')
      INTO restored_hash;
  IF restored_hash IS NOT NULL AND restored_hash <> backup.content_sha256 THEN
    RAISE EXCEPTION 'Restored content does not match the verified backup';
  END IF;
  RETURN restored_hash;
END
$$;

REVOKE ALL ON FUNCTION public.stage10_create_judge_note(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stage10_restore_note(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stage10_create_judge_note(uuid, uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.stage10_restore_note(uuid, uuid, uuid) TO service_role;

COMMIT;
