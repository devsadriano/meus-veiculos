-- Tabela public.perfis para nome, status ('ativa' | 'desativada') e soft delete da conta
CREATE TABLE IF NOT EXISTS public.perfis (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text,
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'desativada')),
  desativada_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_perfis_updated_at ON public.perfis;
CREATE TRIGGER trg_perfis_updated_at
  BEFORE UPDATE ON public.perfis
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "perfis_select_own" ON public.perfis;
CREATE POLICY "perfis_select_own"
  ON public.perfis
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "perfis_insert_own" ON public.perfis;
CREATE POLICY "perfis_insert_own"
  ON public.perfis
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "perfis_update_own" ON public.perfis;
CREATE POLICY "perfis_update_own"
  ON public.perfis
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "perfis_delete_own" ON public.perfis;
CREATE POLICY "perfis_delete_own"
  ON public.perfis
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = id);

-- Backfill idempotente para contas já criadas no Supabase Auth
INSERT INTO public.perfis (id, nome, status)
SELECT
  id,
  COALESCE(NULLIF(trim(raw_user_meta_data->>'nome'), ''), split_part(email, '@', 1)),
  'ativa'
FROM auth.users
ON CONFLICT (id) DO NOTHING;

