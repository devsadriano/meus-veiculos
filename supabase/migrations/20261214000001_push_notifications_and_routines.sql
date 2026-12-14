-- Migration: Notificações Web Push, Preferências Personalizáveis, Sininho In-App, Rotinas Periódicas e Log de Idempotência
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Tabela public.push_subscriptions (múltiplos aparelhos por usuário)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  device_label text,
  disabled_at timestamptz,
  last_used_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON public.push_subscriptions (user_id);

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_select_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_select_own"
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_insert_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_insert_own"
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_update_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_update_own"
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "push_subscriptions_delete_own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_delete_own"
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. Tabela public.notification_preferences (preferências personalizáveis)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT true,
  rotinas_periodicas boolean NOT NULL DEFAULT true,
  manutencao_planos boolean NOT NULL DEFAULT true,
  componentes_pneus boolean NOT NULL DEFAULT true,
  documentos_vencimentos boolean NOT NULL DEFAULT true,
  antecedencia_km integer NOT NULL DEFAULT 500 CHECK (antecedencia_km BETWEEN 50 AND 5000),
  antecedencia_docs_dias integer NOT NULL DEFAULT 30 CHECK (antecedencia_docs_dias BETWEEN 1 AND 90),
  horario_preferido smallint NOT NULL DEFAULT 8 CHECK (horario_preferido BETWEEN 0 AND 23),
  fuso_horario text NOT NULL DEFAULT 'America/Sao_Paulo',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_preferences_select_own" ON public.notification_preferences;
CREATE POLICY "notification_preferences_select_own"
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_preferences_insert_own" ON public.notification_preferences;
CREATE POLICY "notification_preferences_insert_own"
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_preferences_update_own" ON public.notification_preferences;
CREATE POLICY "notification_preferences_update_own"
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_preferences_delete_own" ON public.notification_preferences;
CREATE POLICY "notification_preferences_delete_own"
  ON public.notification_preferences
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. Tabela public.user_notifications (histórico do sininho in-app)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'system',
  title text NOT NULL,
  message text NOT NULL,
  url text NOT NULL DEFAULT '/garagem?tab=manutencao',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON public.user_notifications (user_id, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notifications_select_own" ON public.user_notifications;
CREATE POLICY "user_notifications_select_own"
  ON public.user_notifications
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_notifications_insert_own" ON public.user_notifications;
CREATE POLICY "user_notifications_insert_own"
  ON public.user_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_notifications_update_own" ON public.user_notifications;
CREATE POLICY "user_notifications_update_own"
  ON public.user_notifications
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_notifications_delete_own" ON public.user_notifications;
CREATE POLICY "user_notifications_delete_own"
  ON public.user_notifications
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. Tabela public.rotinas_veiculo (cuidados periódicos em dias por veículo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rotinas_veiculo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  codigo text NOT NULL DEFAULT 'custom',
  titulo text NOT NULL,
  descricao text,
  intervalo_dias integer NOT NULL CHECK (intervalo_dias >= 1 AND intervalo_dias <= 365),
  intervalo_recomendado_dias integer CHECK (
    intervalo_recomendado_dias IS NULL
    OR (intervalo_recomendado_dias >= 1 AND intervalo_recomendado_dias <= 365)
  ),
  dica_recomendacao text,
  ultima_verificacao_em date NOT NULL DEFAULT CURRENT_DATE,
  notificar_push boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rotinas_veiculo_user_veiculo
  ON public.rotinas_veiculo (user_id, veiculo_id, ordem ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_rotinas_veiculo_updated_at ON public.rotinas_veiculo;
CREATE TRIGGER trg_rotinas_veiculo_updated_at
  BEFORE UPDATE ON public.rotinas_veiculo
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.rotinas_veiculo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rotinas_veiculo_select_own" ON public.rotinas_veiculo;
CREATE POLICY "rotinas_veiculo_select_own"
  ON public.rotinas_veiculo
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "rotinas_veiculo_insert_own" ON public.rotinas_veiculo;
CREATE POLICY "rotinas_veiculo_insert_own"
  ON public.rotinas_veiculo
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.veiculos v
      WHERE v.id = veiculo_id
        AND v.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "rotinas_veiculo_update_own" ON public.rotinas_veiculo;
CREATE POLICY "rotinas_veiculo_update_own"
  ON public.rotinas_veiculo
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.veiculos v
      WHERE v.id = veiculo_id
        AND v.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "rotinas_veiculo_delete_own" ON public.rotinas_veiculo;
CREATE POLICY "rotinas_veiculo_delete_own"
  ON public.rotinas_veiculo
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Tabela public.notification_dispatch_log (controle de idempotência/cooldown)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notification_dispatch_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE CASCADE,
  dedupe_key text NOT NULL UNIQUE,
  category text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_dispatch_log_user_sent
  ON public.notification_dispatch_log (user_id, sent_at DESC);

ALTER TABLE public.notification_dispatch_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_dispatch_log_select_own" ON public.notification_dispatch_log;
CREATE POLICY "notification_dispatch_log_select_own"
  ON public.notification_dispatch_log
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_dispatch_log_insert_own" ON public.notification_dispatch_log;
CREATE POLICY "notification_dispatch_log_insert_own"
  ON public.notification_dispatch_log
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notification_dispatch_log_delete_own" ON public.notification_dispatch_log;
CREATE POLICY "notification_dispatch_log_delete_own"
  ON public.notification_dispatch_log
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

