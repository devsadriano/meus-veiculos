-- Migration Fase 2: Diário de Viagem (viagens, paradas_viagem, checklists e vínculo em abastecimentos)
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Tabela public.viagens
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.viagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  origem text,
  destino text,
  status text NOT NULL DEFAULT 'planejada' CHECK (status IN ('planejada', 'em_andamento', 'concluida')),
  data_inicio timestamptz,
  data_fim timestamptz,
  km_estimado integer CHECK (km_estimado IS NULL OR km_estimado >= 0),
  odo_inicio integer CHECK (odo_inicio IS NULL OR odo_inicio >= 0),
  odo_fim integer CHECK (odo_fim IS NULL OR odo_fim >= 0),
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_viagens_user_veiculo_created
  ON public.viagens (user_id, veiculo_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_viagens_veiculo_ativa
  ON public.viagens (veiculo_id)
  WHERE status = 'em_andamento';

DROP TRIGGER IF EXISTS trg_viagens_updated_at ON public.viagens;
CREATE TRIGGER trg_viagens_updated_at
  BEFORE UPDATE ON public.viagens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.viagens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "viagens_select_own" ON public.viagens;
CREATE POLICY "viagens_select_own"
  ON public.viagens
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "viagens_insert_own" ON public.viagens;
CREATE POLICY "viagens_insert_own"
  ON public.viagens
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

DROP POLICY IF EXISTS "viagens_update_own" ON public.viagens;
CREATE POLICY "viagens_update_own"
  ON public.viagens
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

DROP POLICY IF EXISTS "viagens_delete_own" ON public.viagens;
CREATE POLICY "viagens_delete_own"
  ON public.viagens
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. Tabela public.paradas_viagem
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.paradas_viagem (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  viagem_id uuid NOT NULL REFERENCES public.viagens(id) ON DELETE CASCADE,
  ordem integer NOT NULL DEFAULT 0,
  titulo text NOT NULL,
  tipo text NOT NULL DEFAULT 'parada' CHECK (
    tipo IN ('saida', 'abastecimento', 'descanso', 'ponto_turistico', 'pedagio', 'hospedagem', 'parada', 'chegada')
  ),
  km_previsto integer CHECK (km_previsto IS NULL OR km_previsto >= 0),
  checkin_em timestamptz,
  checkin_odo_km integer CHECK (checkin_odo_km IS NULL OR checkin_odo_km >= 0),
  latitude numeric(9,6),
  longitude numeric(9,6),
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paradas_viagem_viagem_ordem
  ON public.paradas_viagem (viagem_id, ordem ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_paradas_viagem_user
  ON public.paradas_viagem (user_id, viagem_id);

DROP TRIGGER IF EXISTS trg_paradas_viagem_updated_at ON public.paradas_viagem;
CREATE TRIGGER trg_paradas_viagem_updated_at
  BEFORE UPDATE ON public.paradas_viagem
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.paradas_viagem ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paradas_viagem_select_own" ON public.paradas_viagem;
CREATE POLICY "paradas_viagem_select_own"
  ON public.paradas_viagem
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "paradas_viagem_insert_own" ON public.paradas_viagem;
CREATE POLICY "paradas_viagem_insert_own"
  ON public.paradas_viagem
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id = viagem_id
        AND vg.user_id = (select auth.uid())
        AND vg.veiculo_id = veiculo_id
    )
  );

DROP POLICY IF EXISTS "paradas_viagem_update_own" ON public.paradas_viagem;
CREATE POLICY "paradas_viagem_update_own"
  ON public.paradas_viagem
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id = viagem_id
        AND vg.user_id = (select auth.uid())
        AND vg.veiculo_id = veiculo_id
    )
  );

DROP POLICY IF EXISTS "paradas_viagem_delete_own" ON public.paradas_viagem;
CREATE POLICY "paradas_viagem_delete_own"
  ON public.paradas_viagem
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. Tabela public.checklists
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  viagem_id uuid NOT NULL REFERENCES public.viagens(id) ON DELETE CASCADE,
  categoria text NOT NULL DEFAULT 'geral' CHECK (
    categoria IN ('moto_veiculo', 'documentos', 'bagagem', 'seguranca', 'geral')
  ),
  titulo text NOT NULL,
  concluido boolean NOT NULL DEFAULT false,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checklists_viagem_ordem
  ON public.checklists (viagem_id, concluido ASC, ordem ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_checklists_user
  ON public.checklists (user_id, viagem_id);

DROP TRIGGER IF EXISTS trg_checklists_updated_at ON public.checklists;
CREATE TRIGGER trg_checklists_updated_at
  BEFORE UPDATE ON public.checklists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.checklists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "checklists_select_own" ON public.checklists;
CREATE POLICY "checklists_select_own"
  ON public.checklists
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "checklists_insert_own" ON public.checklists;
CREATE POLICY "checklists_insert_own"
  ON public.checklists
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id = viagem_id
        AND vg.user_id = (select auth.uid())
        AND vg.veiculo_id = veiculo_id
    )
  );

DROP POLICY IF EXISTS "checklists_update_own" ON public.checklists;
CREATE POLICY "checklists_update_own"
  ON public.checklists
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id = viagem_id
        AND vg.user_id = (select auth.uid())
        AND vg.veiculo_id = veiculo_id
    )
  );

DROP POLICY IF EXISTS "checklists_delete_own" ON public.checklists;
CREATE POLICY "checklists_delete_own"
  ON public.checklists
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. FK e RLS de viagem_id em public.abastecimentos
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'abastecimentos_viagem_id_fkey'
      AND conrelid = 'public.abastecimentos'::regclass
  ) THEN
    ALTER TABLE public.abastecimentos
      ADD CONSTRAINT abastecimentos_viagem_id_fkey
      FOREIGN KEY (viagem_id) REFERENCES public.viagens(id) ON DELETE SET NULL;
  END IF;
END $$;

DROP POLICY IF EXISTS "abastecimentos_insert_own" ON public.abastecimentos;
CREATE POLICY "abastecimentos_insert_own"
  ON public.abastecimentos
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
    AND (
      viagem_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.viagens vg
        WHERE vg.id = viagem_id
          AND vg.user_id = (select auth.uid())
          AND vg.veiculo_id = veiculo_id
      )
    )
  );

DROP POLICY IF EXISTS "abastecimentos_update_own" ON public.abastecimentos;
CREATE POLICY "abastecimentos_update_own"
  ON public.abastecimentos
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
    AND (
      viagem_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.viagens vg
        WHERE vg.id = viagem_id
          AND vg.user_id = (select auth.uid())
          AND vg.veiculo_id = veiculo_id
      )
    )
  );

