BEGIN;

ALTER TABLE public.vault_notes
  ADD COLUMN IF NOT EXISTS note_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS vault_notes_note_id_key ON public.vault_notes (note_id);

CREATE SEQUENCE IF NOT EXISTS public.vault_notes_id_seq AS integer;
ALTER SEQUENCE public.vault_notes_id_seq OWNED BY public.vault_notes.id;
ALTER TABLE public.vault_notes
  ALTER COLUMN id SET DEFAULT nextval('public.vault_notes_id_seq');
SELECT setval('public.vault_notes_id_seq', greatest(
  (SELECT coalesce(max(id), 0) FROM public.vault_notes),
  (SELECT last_value FROM public.vault_notes_id_seq)
));

ALTER TABLE public.vault_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.vault_notes FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON SEQUENCE public.vault_notes_id_seq FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vault_notes TO service_role;
GRANT USAGE ON SEQUENCE public.vault_notes_id_seq TO service_role;

COMMIT;
