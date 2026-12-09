-- Tabelas do Assistente IA (conversas e mensagens) com RLS estrito por auth.uid()

CREATE TABLE IF NOT EXISTS public.chat_conversas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE SET NULL,
  titulo text NOT NULL DEFAULT 'Nova conversa',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_conversas_user_updated
  ON public.chat_conversas (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_chat_conversas_updated_at ON public.chat_conversas;
CREATE TRIGGER trg_chat_conversas_updated_at
  BEFORE UPDATE ON public.chat_conversas
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.chat_conversas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_conversas_select_own" ON public.chat_conversas;
CREATE POLICY "chat_conversas_select_own"
  ON public.chat_conversas
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_conversas_insert_own" ON public.chat_conversas;
CREATE POLICY "chat_conversas_insert_own"
  ON public.chat_conversas
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_conversas_update_own" ON public.chat_conversas;
CREATE POLICY "chat_conversas_update_own"
  ON public.chat_conversas
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_conversas_delete_own" ON public.chat_conversas;
CREATE POLICY "chat_conversas_delete_own"
  ON public.chat_conversas
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.chat_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversa_id uuid NOT NULL REFERENCES public.chat_conversas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  conteudo text NOT NULL,
  ferramentas_usadas jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_mensagens_conversa_created
  ON public.chat_mensagens (conversa_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_mensagens_user
  ON public.chat_mensagens (user_id);

ALTER TABLE public.chat_mensagens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_mensagens_select_own" ON public.chat_mensagens;
CREATE POLICY "chat_mensagens_select_own"
  ON public.chat_mensagens
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_mensagens_insert_own" ON public.chat_mensagens;
CREATE POLICY "chat_mensagens_insert_own"
  ON public.chat_mensagens
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_mensagens_update_own" ON public.chat_mensagens;
CREATE POLICY "chat_mensagens_update_own"
  ON public.chat_mensagens
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "chat_mensagens_delete_own" ON public.chat_mensagens;
CREATE POLICY "chat_mensagens_delete_own"
  ON public.chat_mensagens
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

