-- Migration SaaS: Planos em perfis, controle de uso/rate limit de IA,
-- bloqueio de conta desativada nas RPCs e endurecimento de RLS em chat_mensagens.
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Coluna plano em public.perfis + proteção contra auto-promoção
-- ============================================================================
ALTER TABLE public.perfis
  ADD COLUMN IF NOT EXISTS plano text NOT NULL DEFAULT 'free';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'perfis_plano_check'
      AND conrelid = 'public.perfis'::regclass
  ) THEN
    ALTER TABLE public.perfis
      ADD CONSTRAINT perfis_plano_check
      CHECK (plano IN ('free', 'pro', 'admin'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_perfis_plano()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- Usuários autenticados via API cliente não podem se promover de plano.
  -- Alterações de plano ocorrem via SQL Editor (auth.uid() IS NULL) ou service_role.
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plano := 'free';
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.plano := OLD.plano;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_perfis_guard_plano ON public.perfis;
CREATE TRIGGER trg_perfis_guard_plano
  BEFORE INSERT OR UPDATE ON public.perfis
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_perfis_plano();

-- ============================================================================
-- 2. Tabela public.uso_ia (log enxuto para rate limit e cota diária)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.uso_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('ocr', 'assistente')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_uso_ia_user_tipo_created
  ON public.uso_ia (user_id, tipo, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_uso_ia_created
  ON public.uso_ia (created_at DESC);

ALTER TABLE public.uso_ia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "uso_ia_select_own" ON public.uso_ia;
CREATE POLICY "uso_ia_select_own"
  ON public.uso_ia
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. RPC consume_ai_quota(p_tipo text): checa burst, cota diária e teto global
-- ============================================================================
CREATE OR REPLACE FUNCTION public.consume_ai_quota(p_tipo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := 'ativa';
  v_plano text := 'free';
  v_burst_limit integer;
  v_daily_limit integer;
  v_global_limit integer;
  v_used_minute integer;
  v_used_today integer;
  v_used_global integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'unauthorized'
    );
  END IF;

  IF p_tipo NOT IN ('ocr', 'assistente') THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'invalid_type'
    );
  END IF;

  SELECT COALESCE(p.status, 'ativa'), COALESCE(p.plano, 'free')
  INTO v_status, v_plano
  FROM public.perfis p
  WHERE p.id = v_uid;

  IF NOT FOUND THEN
    v_status := 'ativa';
    v_plano := 'free';
  END IF;

  IF v_status = 'desativada' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'account_deactivated',
      'plano', v_plano
    );
  END IF;

  IF v_plano NOT IN ('free', 'pro', 'admin') THEN
    v_plano := 'free';
  END IF;

  v_burst_limit := CASE v_plano
    WHEN 'admin' THEN 30
    WHEN 'pro' THEN 12
    ELSE 5
  END;

  IF p_tipo = 'ocr' THEN
    v_daily_limit := CASE v_plano
      WHEN 'admin' THEN 200
      WHEN 'pro' THEN 40
      ELSE 5
    END;
  ELSE
    v_daily_limit := CASE v_plano
      WHEN 'admin' THEN 300
      WHEN 'pro' THEN 60
      ELSE 10
    END;
  END IF;

  v_global_limit := CASE v_plano
    WHEN 'admin' THEN 400
    ELSE 250
  END;

  -- Serializa checagens concorrentes do mesmo usuário na mesma transação
  PERFORM pg_advisory_xact_lock(hashtext('uso_ia:' || v_uid::text));

  SELECT COUNT(*)::integer
  INTO v_used_minute
  FROM public.uso_ia u
  WHERE u.user_id = v_uid
    AND u.created_at >= now() - interval '1 minute';

  SELECT COUNT(*)::integer
  INTO v_used_today
  FROM public.uso_ia u
  WHERE u.user_id = v_uid
    AND u.tipo = p_tipo
    AND u.created_at >= now() - interval '24 hours';

  IF v_used_minute >= v_burst_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'burst_limit',
      'plano', v_plano,
      'used_today', v_used_today,
      'daily_limit', v_daily_limit,
      'remaining_today', GREATEST(0, v_daily_limit - v_used_today),
      'burst_limit', v_burst_limit,
      'retry_after_seconds', 60
    );
  END IF;

  IF v_used_today >= v_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'daily_user_limit',
      'plano', v_plano,
      'used_today', v_used_today,
      'daily_limit', v_daily_limit,
      'remaining_today', 0,
      'burst_limit', v_burst_limit,
      'retry_after_seconds', 3600
    );
  END IF;

  SELECT COUNT(*)::integer
  INTO v_used_global
  FROM public.uso_ia u
  WHERE u.created_at >= now() - interval '24 hours';

  IF v_used_global >= v_global_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'daily_global_limit',
      'plano', v_plano,
      'used_today', v_used_today,
      'daily_limit', v_daily_limit,
      'remaining_today', GREATEST(0, v_daily_limit - v_used_today),
      'burst_limit', v_burst_limit,
      'retry_after_seconds', 3600
    );
  END IF;

  INSERT INTO public.uso_ia (user_id, tipo)
  VALUES (v_uid, p_tipo);

  RETURN jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'plano', v_plano,
    'used_today', v_used_today + 1,
    'daily_limit', v_daily_limit,
    'remaining_today', GREATEST(0, v_daily_limit - (v_used_today + 1)),
    'burst_limit', v_burst_limit,
    'retry_after_seconds', 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_quota(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(text) TO authenticated;

-- ============================================================================
-- 4. RPC get_ai_quota_status(): leitura do consumo diário sem consumir cota
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_ai_quota_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_plano text := 'free';
  v_ocr_used integer := 0;
  v_assistant_used integer := 0;
  v_ocr_limit integer := 5;
  v_assistant_limit integer := 10;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'plano', 'free',
      'ocr_used_today', 0,
      'ocr_daily_limit', 5,
      'assistant_used_today', 0,
      'assistant_daily_limit', 10
    );
  END IF;

  SELECT COALESCE(p.plano, 'free')
  INTO v_plano
  FROM public.perfis p
  WHERE p.id = v_uid;

  IF NOT FOUND OR v_plano NOT IN ('free', 'pro', 'admin') THEN
    v_plano := 'free';
  END IF;

  v_ocr_limit := CASE v_plano
    WHEN 'admin' THEN 200
    WHEN 'pro' THEN 40
    ELSE 5
  END;

  v_assistant_limit := CASE v_plano
    WHEN 'admin' THEN 300
    WHEN 'pro' THEN 60
    ELSE 10
  END;

  SELECT
    COUNT(*) FILTER (WHERE u.tipo = 'ocr')::integer,
    COUNT(*) FILTER (WHERE u.tipo = 'assistente')::integer
  INTO v_ocr_used, v_assistant_used
  FROM public.uso_ia u
  WHERE u.user_id = v_uid
    AND u.created_at >= now() - interval '24 hours';

  RETURN jsonb_build_object(
    'plano', v_plano,
    'ocr_used_today', COALESCE(v_ocr_used, 0),
    'ocr_daily_limit', v_ocr_limit,
    'assistant_used_today', COALESCE(v_assistant_used, 0),
    'assistant_daily_limit', v_assistant_limit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_ai_quota_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ai_quota_status() TO authenticated;

-- ============================================================================
-- 5. Endurecer policy de INSERT em public.chat_mensagens
-- ============================================================================
DROP POLICY IF EXISTS "chat_mensagens_insert_own" ON public.chat_mensagens;
CREATE POLICY "chat_mensagens_insert_own"
  ON public.chat_mensagens
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.chat_conversas c
      WHERE c.id = conversa_id
        AND c.user_id = (select auth.uid())
    )
  );

