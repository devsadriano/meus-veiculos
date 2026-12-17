-- Migration: Selo Apoiador Oficial e controle automático de expiração do Plano Pro (pro_ate)
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Novas colunas em public.perfis + proteção no trigger guard_perfis_plano
-- ============================================================================
ALTER TABLE public.perfis
  ADD COLUMN IF NOT EXISTS pro_ate timestamptz,
  ADD COLUMN IF NOT EXISTS apoiador_oficial boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.guard_perfis_plano()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- Usuários autenticados via API cliente não podem alterar plano, is_admin, pro_ate ou apoiador_oficial.
  -- Alterações administrativas ocorrem via SQL Editor (auth.uid() IS NULL)
  -- ou via RPC admin_update_user_account (app.admin_rpc = 'on').
  IF auth.uid() IS NOT NULL AND current_setting('app.admin_rpc', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plano := 'free';
      NEW.is_admin := false;
      NEW.pro_ate := NULL;
      NEW.apoiador_oficial := false;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.plano := OLD.plano;
      NEW.is_admin := OLD.is_admin;
      NEW.pro_ate := OLD.pro_ate;
      NEW.apoiador_oficial := OLD.apoiador_oficial;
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
-- 2. Atualizar consume_ai_quota() considerando pro_ate automático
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
  v_effective_plano text := 'free';
  v_pro_ate timestamptz := NULL;
  v_is_admin boolean := false;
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

  SELECT
    COALESCE(p.status, 'ativa'),
    COALESCE(p.plano, 'free'),
    p.pro_ate,
    COALESCE(p.is_admin, false)
  INTO v_status, v_plano, v_pro_ate, v_is_admin
  FROM public.perfis p
  WHERE p.id = v_uid;

  IF NOT FOUND THEN
    v_status := 'ativa';
    v_plano := 'free';
    v_pro_ate := NULL;
    v_is_admin := false;
  END IF;

  IF v_status = 'desativada' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'account_deactivated',
      'plano', 'free'
    );
  END IF;

  IF v_plano NOT IN ('free', 'pro') THEN
    v_plano := 'free';
  END IF;

  v_effective_plano := CASE
    WHEN v_plano = 'pro' AND (v_pro_ate IS NULL OR v_pro_ate >= now()) THEN 'pro'
    ELSE 'free'
  END;

  IF v_is_admin THEN
    v_burst_limit := 30;
    v_daily_limit := CASE WHEN p_tipo = 'ocr' THEN 200 ELSE 300 END;
    v_global_limit := 400;
  ELSIF v_effective_plano = 'pro' THEN
    v_burst_limit := 12;
    v_daily_limit := CASE WHEN p_tipo = 'ocr' THEN 40 ELSE 60 END;
    v_global_limit := 250;
  ELSE
    v_burst_limit := 5;
    v_daily_limit := CASE WHEN p_tipo = 'ocr' THEN 5 ELSE 10 END;
    v_global_limit := 250;
  END IF;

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
      'plano', v_effective_plano,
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
      'plano', v_effective_plano,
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
      'plano', v_effective_plano,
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
    'plano', v_effective_plano,
    'used_today', v_used_today + 1,
    'daily_limit', v_daily_limit,
    'remaining_today', GREATEST(0, v_daily_limit - (v_used_today + 1)),
    'burst_limit', v_burst_limit,
    'retry_after_seconds', 0
  );
END;
$$;

-- ============================================================================
-- 3. Atualizar get_ai_quota_status() retornando pro_ate, pro_expired e apoiador_oficial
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
  v_effective_plano text := 'free';
  v_pro_ate timestamptz := NULL;
  v_pro_expired boolean := false;
  v_apoiador_oficial boolean := false;
  v_is_admin boolean := false;
  v_ocr_used integer := 0;
  v_assistant_used integer := 0;
  v_ocr_limit integer := 5;
  v_assistant_limit integer := 10;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'plano', 'free',
      'raw_plano', 'free',
      'pro_ate', NULL,
      'pro_expired', false,
      'apoiador_oficial', false,
      'is_admin', false,
      'ocr_used_today', 0,
      'ocr_daily_limit', 5,
      'assistant_used_today', 0,
      'assistant_daily_limit', 10
    );
  END IF;

  SELECT
    COALESCE(p.plano, 'free'),
    p.pro_ate,
    COALESCE(p.apoiador_oficial, false),
    COALESCE(p.is_admin, false)
  INTO v_plano, v_pro_ate, v_apoiador_oficial, v_is_admin
  FROM public.perfis p
  WHERE p.id = v_uid;

  IF NOT FOUND OR v_plano NOT IN ('free', 'pro') THEN
    v_plano := 'free';
    v_pro_ate := NULL;
    v_apoiador_oficial := COALESCE(v_apoiador_oficial, false);
    v_is_admin := COALESCE(v_is_admin, false);
  END IF;

  v_pro_expired := (v_plano = 'pro' AND v_pro_ate IS NOT NULL AND v_pro_ate < now());
  v_effective_plano := CASE
    WHEN v_plano = 'pro' AND (v_pro_ate IS NULL OR v_pro_ate >= now()) THEN 'pro'
    ELSE 'free'
  END;

  IF v_is_admin THEN
    v_ocr_limit := 200;
    v_assistant_limit := 300;
  ELSIF v_effective_plano = 'pro' THEN
    v_ocr_limit := 40;
    v_assistant_limit := 60;
  ELSE
    v_ocr_limit := 5;
    v_assistant_limit := 10;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE u.tipo = 'ocr')::integer,
    COUNT(*) FILTER (WHERE u.tipo = 'assistente')::integer
  INTO v_ocr_used, v_assistant_used
  FROM public.uso_ia u
  WHERE u.user_id = v_uid
    AND u.created_at >= now() - interval '24 hours';

  RETURN jsonb_build_object(
    'plano', v_effective_plano,
    'raw_plano', v_plano,
    'pro_ate', v_pro_ate,
    'pro_expired', v_pro_expired,
    'apoiador_oficial', v_apoiador_oficial,
    'is_admin', v_is_admin,
    'ocr_used_today', COALESCE(v_ocr_used, 0),
    'ocr_daily_limit', v_ocr_limit,
    'assistant_used_today', COALESCE(v_assistant_used, 0),
    'assistant_daily_limit', v_assistant_limit
  );
END;
$$;

-- ============================================================================
-- 4. Atualizar admin_get_overview() e admin_list_users()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_users integer := 0;
  v_active_users integer := 0;
  v_deactivated_users integer := 0;
  v_pro_users integer := 0;
  v_free_users integer := 0;
  v_admin_users integer := 0;
  v_supporters_count integer := 0;
  v_total_vehicles integer := 0;
  v_total_fuel_entries integer := 0;
  v_ai_global_24h integer := 0;
  v_ai_ocr_24h integer := 0;
  v_ai_assistant_24h integer := 0;
  v_ai_7d_total integer := 0;
  v_ai_30d_total integer := 0;
  v_ai_ocr_30d integer := 0;
  v_ai_assistant_30d integer := 0;
  v_daily_series jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.status, 'ativa') = 'ativa')::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.status, 'ativa') = 'desativada')::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.plano, 'free') = 'pro' AND (p.pro_ate IS NULL OR p.pro_ate >= now()))::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.plano, 'free') <> 'pro' OR (p.pro_ate IS NOT NULL AND p.pro_ate < now()))::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.is_admin, false) = true)::integer,
    COUNT(*) FILTER (WHERE COALESCE(p.apoiador_oficial, false) = true)::integer
  INTO
    v_total_users,
    v_active_users,
    v_deactivated_users,
    v_pro_users,
    v_free_users,
    v_admin_users,
    v_supporters_count
  FROM auth.users au
  LEFT JOIN public.perfis p ON p.id = au.id;

  SELECT COUNT(*)::integer INTO v_total_vehicles FROM public.veiculos;
  SELECT COUNT(*)::integer INTO v_total_fuel_entries FROM public.abastecimentos;

  SELECT
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '24 hours')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '24 hours' AND u.tipo = 'ocr')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '24 hours' AND u.tipo = 'assistente')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '7 days')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '30 days')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '30 days' AND u.tipo = 'ocr')::integer,
    COUNT(*) FILTER (WHERE u.created_at >= now() - interval '30 days' AND u.tipo = 'assistente')::integer
  INTO
    v_ai_global_24h,
    v_ai_ocr_24h,
    v_ai_assistant_24h,
    v_ai_7d_total,
    v_ai_30d_total,
    v_ai_ocr_30d,
    v_ai_assistant_30d
  FROM public.uso_ia u;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'day', to_char(d.day_date, 'YYYY-MM-DD'),
        'ocr', COALESCE(agg.ocr_count, 0),
        'assistente', COALESCE(agg.assistant_count, 0),
        'total', COALESCE(agg.total_count, 0)
      )
      ORDER BY d.day_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_series
  FROM (
    SELECT generate_series(
      (now() AT TIME ZONE 'America/Sao_Paulo')::date - 6,
      (now() AT TIME ZONE 'America/Sao_Paulo')::date,
      interval '1 day'
    )::date AS day_date
  ) d
  LEFT JOIN (
    SELECT
      (u.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day_date,
      COUNT(*) FILTER (WHERE u.tipo = 'ocr')::integer AS ocr_count,
      COUNT(*) FILTER (WHERE u.tipo = 'assistente')::integer AS assistant_count,
      COUNT(*)::integer AS total_count
    FROM public.uso_ia u
    WHERE u.created_at >= now() - interval '8 days'
    GROUP BY 1
  ) agg ON agg.day_date = d.day_date;

  RETURN jsonb_build_object(
    'total_users', v_total_users,
    'active_users', v_active_users,
    'deactivated_users', v_deactivated_users,
    'pro_users', v_pro_users,
    'free_users', v_free_users,
    'admin_users', v_admin_users,
    'supporters_count', v_supporters_count,
    'total_vehicles', v_total_vehicles,
    'total_fuel_entries', v_total_fuel_entries,
    'ai_global_24h', v_ai_global_24h,
    'ai_global_daily_limit', 250,
    'ai_ocr_24h', v_ai_ocr_24h,
    'ai_assistant_24h', v_ai_assistant_24h,
    'ai_7d_total', v_ai_7d_total,
    'ai_30d_total', v_ai_30d_total,
    'ai_ocr_30d', v_ai_ocr_30d,
    'ai_assistant_30d', v_ai_assistant_30d,
    'daily_ai_series', v_daily_series
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_users jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.assert_is_admin();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', au.id,
        'email', COALESCE(au.email, ''),
        'nome', COALESCE(
          NULLIF(btrim(p.nome), ''),
          NULLIF(btrim(au.raw_user_meta_data->>'nome'), ''),
          split_part(COALESCE(au.email, ''), '@', 1)
        ),
        'plano', CASE
          WHEN COALESCE(p.plano, 'free') = 'pro' AND (p.pro_ate IS NULL OR p.pro_ate >= now()) THEN 'pro'
          ELSE 'free'
        END,
        'pro_ate', p.pro_ate,
        'pro_expired', (COALESCE(p.plano, 'free') = 'pro' AND p.pro_ate IS NOT NULL AND p.pro_ate < now()),
        'apoiador_oficial', COALESCE(p.apoiador_oficial, false),
        'is_admin', COALESCE(p.is_admin, false),
        'status', COALESCE(p.status, 'ativa'),
        'desativada_em', p.desativada_em,
        'created_at', au.created_at,
        'last_sign_in_at', au.last_sign_in_at,
        'email_confirmed_at', au.email_confirmed_at,
        'vehicles_count', COALESCE(v_agg.cnt, 0),
        'entries_count', COALESCE(a_agg.cnt, 0),
        'ocr_24h', COALESCE(u_agg.ocr_24h, 0),
        'assistant_24h', COALESCE(u_agg.assistant_24h, 0),
        'ai_30d', COALESCE(u_agg.ai_30d, 0)
      )
      ORDER BY au.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_users
  FROM auth.users au
  LEFT JOIN public.perfis p ON p.id = au.id
  LEFT JOIN (
    SELECT user_id, COUNT(*)::integer AS cnt
    FROM public.veiculos
    GROUP BY user_id
  ) v_agg ON v_agg.user_id = au.id
  LEFT JOIN (
    SELECT user_id, COUNT(*)::integer AS cnt
    FROM public.abastecimentos
    GROUP BY user_id
  ) a_agg ON a_agg.user_id = au.id
  LEFT JOIN (
    SELECT
      user_id,
      COUNT(*) FILTER (WHERE tipo = 'ocr' AND created_at >= now() - interval '24 hours')::integer AS ocr_24h,
      COUNT(*) FILTER (WHERE tipo = 'assistente' AND created_at >= now() - interval '24 hours')::integer AS assistant_24h,
      COUNT(*) FILTER (WHERE created_at >= now() - interval '30 days')::integer AS ai_30d
    FROM public.uso_ia
    GROUP BY user_id
  ) u_agg ON u_agg.user_id = au.id;

  RETURN v_users;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- ============================================================================
-- 5. Recriar admin_update_user_account() sem overload, com dias de Pro e selo
-- ============================================================================
DROP FUNCTION IF EXISTS public.admin_update_user_account(uuid, text, text, boolean);

CREATE OR REPLACE FUNCTION public.admin_update_user_account(
  p_target_user_id uuid,
  p_plano text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_is_admin boolean DEFAULT NULL,
  p_add_pro_days integer DEFAULT NULL,
  p_clear_pro_expiration boolean DEFAULT false,
  p_apoiador_oficial boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid uuid := auth.uid();
  v_target_email text;
  v_target_meta_nome text;
  v_updated public.perfis%ROWTYPE;
BEGIN
  PERFORM public.assert_is_admin();

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'TARGET_USER_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF p_plano IS NOT NULL AND p_plano NOT IN ('free', 'pro') THEN
    RAISE EXCEPTION 'INVALID_PLAN' USING ERRCODE = '22023';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('ativa', 'desativada') THEN
    RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = '22023';
  END IF;

  IF p_add_pro_days IS NOT NULL AND (p_add_pro_days <= 0 OR p_add_pro_days > 3650) THEN
    RAISE EXCEPTION 'INVALID_PRO_DAYS' USING ERRCODE = '22023';
  END IF;

  IF p_target_user_id = v_caller_uid AND (p_status = 'desativada' OR p_is_admin = false) THEN
    RAISE EXCEPTION 'CANNOT_LOCKOUT_SELF' USING ERRCODE = 'P0001';
  END IF;

  SELECT au.email, NULLIF(btrim(au.raw_user_meta_data->>'nome'), '')
  INTO v_target_email, v_target_meta_nome
  FROM auth.users au
  WHERE au.id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  PERFORM set_config('app.admin_rpc', 'on', true);

  INSERT INTO public.perfis (id, nome, status, plano, is_admin, apoiador_oficial)
  VALUES (
    p_target_user_id,
    COALESCE(v_target_meta_nome, split_part(COALESCE(v_target_email, ''), '@', 1)),
    'ativa',
    'free',
    false,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.perfis
  SET
    plano = CASE
      WHEN p_add_pro_days IS NOT NULL AND p_add_pro_days > 0 THEN 'pro'
      ELSE COALESCE(p_plano, plano)
    END,
    pro_ate = CASE
      WHEN p_add_pro_days IS NOT NULL AND p_add_pro_days > 0 THEN
        GREATEST(COALESCE(pro_ate, now()), now()) + make_interval(days => p_add_pro_days)
      WHEN p_plano = 'free' OR p_clear_pro_expiration THEN NULL
      ELSE pro_ate
    END,
    apoiador_oficial = COALESCE(p_apoiador_oficial, apoiador_oficial),
    status = COALESCE(p_status, status),
    desativada_em = CASE
      WHEN p_status = 'desativada' THEN COALESCE(desativada_em, now())
      WHEN p_status = 'ativa' THEN NULL
      ELSE desativada_em
    END,
    is_admin = COALESCE(p_is_admin, is_admin)
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'nome', v_updated.nome,
    'plano', v_updated.plano,
    'pro_ate', v_updated.pro_ate,
    'apoiador_oficial', v_updated.apoiador_oficial,
    'is_admin', v_updated.is_admin,
    'status', v_updated.status,
    'desativada_em', v_updated.desativada_em
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_account(uuid, text, text, boolean, integer, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_account(uuid, text, text, boolean, integer, boolean, boolean) TO authenticated;
