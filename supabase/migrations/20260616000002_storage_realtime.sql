-- Storage bucket captures de dépôt + Realtime + expiration planifiée

-- Bucket privé pour les preuves de paiement
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'deposit-proofs',
  'deposit-proofs',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Upload : tout visiteur (anon) peut déposer une preuve
DROP POLICY IF EXISTS deposit_proofs_insert_anon ON storage.objects;
CREATE POLICY deposit_proofs_insert_anon ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'deposit-proofs');

-- Lecture : admin uniquement (signed URL côté dashboard)
DROP POLICY IF EXISTS deposit_proofs_select_admin ON storage.objects;
CREATE POLICY deposit_proofs_select_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'deposit-proofs'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- Suppression : admin (nettoyage preuves orphelines)
DROP POLICY IF EXISTS deposit_proofs_delete_admin ON storage.objects;
CREATE POLICY deposit_proofs_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'deposit-proofs'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- Realtime dashboard admin
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tickets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tickets;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'activity_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;
  END IF;
END $$;

-- Expiration auto des demandes > 30 min
-- Si pg_cron est activé sur ton projet Supabase, exécute manuellement dans SQL Editor :
--   SELECT cron.schedule('expire-pending-validations', '*/5 * * * *',
--     $$SELECT public.expire_stale_pending_validations();$$);
-- Sinon : Supabase Dashboard → Database → Extensions → pg_cron, ou Edge Function planifiée.
