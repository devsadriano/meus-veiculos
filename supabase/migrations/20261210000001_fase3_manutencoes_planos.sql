-- Migration Fase 3: Manutenção & Garantia (planos_manutencao, manutencoes e bucket privado)
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Tabela public.planos_manutencao (regras editáveis por veículo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.planos_manutencao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  nome text NOT NULL,
  categoria text NOT NULL DEFAULT 'revisao',
  tipo_regra text NOT NULL CHECK (tipo_regra IN ('marco_fixo', 'odometro_real')),
  primeiro_marco_km integer CHECK (primeiro_marco_km IS NULL OR primeiro_marco_km > 0),
  intervalo_km integer CHECK (intervalo_km IS NULL OR intervalo_km > 0),
  tolerancia_primeiro_km integer NOT NULL DEFAULT 100 CHECK (tolerancia_primeiro_km >= 0),
  tolerancia_km integer NOT NULL DEFAULT 500 CHECK (tolerancia_km >= 0),
  primeiro_prazo_meses integer CHECK (primeiro_prazo_meses IS NULL OR primeiro_prazo_meses > 0),
  tolerancia_primeiro_dias integer NOT NULL DEFAULT 9 CHECK (tolerancia_primeiro_dias >= 0),
  intervalo_meses integer CHECK (intervalo_meses IS NULL OR intervalo_meses > 0),
  tolerancia_dias integer NOT NULL DEFAULT 18 CHECK (tolerancia_dias >= 0),
  severo_reduz_metade boolean NOT NULL DEFAULT false,
  especificacao text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planos_manutencao_user_veiculo
  ON public.planos_manutencao (user_id, veiculo_id, ordem ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_planos_manutencao_updated_at ON public.planos_manutencao;
CREATE TRIGGER trg_planos_manutencao_updated_at
  BEFORE UPDATE ON public.planos_manutencao
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.planos_manutencao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "planos_manutencao_select_own" ON public.planos_manutencao;
CREATE POLICY "planos_manutencao_select_own"
  ON public.planos_manutencao
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "planos_manutencao_insert_own" ON public.planos_manutencao;
CREATE POLICY "planos_manutencao_insert_own"
  ON public.planos_manutencao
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

DROP POLICY IF EXISTS "planos_manutencao_update_own" ON public.planos_manutencao;
CREATE POLICY "planos_manutencao_update_own"
  ON public.planos_manutencao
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

DROP POLICY IF EXISTS "planos_manutencao_delete_own" ON public.planos_manutencao;
CREATE POLICY "planos_manutencao_delete_own"
  ON public.planos_manutencao
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. Tabela public.manutencoes (histórico de revisões, peças e serviços)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.manutencoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  plano_id uuid REFERENCES public.planos_manutencao(id) ON DELETE SET NULL,
  titulo text NOT NULL,
  tipo text NOT NULL DEFAULT 'preventiva' CHECK (tipo IN ('revisao_garantia', 'preventiva', 'corretiva', 'melhoria')),
  categoria text NOT NULL DEFAULT 'revisao',
  marco_km integer CHECK (marco_km IS NULL OR marco_km >= 0),
  data_realizacao date NOT NULL,
  odo_km integer NOT NULL CHECK (odo_km >= 0),
  valor_total numeric(10,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
  oficina_nome text,
  garantia_carimbada boolean NOT NULL DEFAULT false,
  observacoes text,
  comprovante_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_manutencoes_user_veiculo_data
  ON public.manutencoes (user_id, veiculo_id, data_realizacao DESC, odo_km DESC);

CREATE INDEX IF NOT EXISTS idx_manutencoes_plano
  ON public.manutencoes (plano_id)
  WHERE plano_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_manutencoes_updated_at ON public.manutencoes;
CREATE TRIGGER trg_manutencoes_updated_at
  BEFORE UPDATE ON public.manutencoes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.manutencoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "manutencoes_select_own" ON public.manutencoes;
CREATE POLICY "manutencoes_select_own"
  ON public.manutencoes
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "manutencoes_insert_own" ON public.manutencoes;
CREATE POLICY "manutencoes_insert_own"
  ON public.manutencoes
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
      plano_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.planos_manutencao pm
        WHERE pm.id = plano_id
          AND pm.veiculo_id = veiculo_id
          AND pm.user_id = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "manutencoes_update_own" ON public.manutencoes;
CREATE POLICY "manutencoes_update_own"
  ON public.manutencoes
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
      plano_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.planos_manutencao pm
        WHERE pm.id = plano_id
          AND pm.veiculo_id = veiculo_id
          AND pm.user_id = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "manutencoes_delete_own" ON public.manutencoes;
CREATE POLICY "manutencoes_delete_own"
  ON public.manutencoes
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. Storage privado (manutencoes-comprovantes)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'manutencoes-comprovantes',
  'manutencoes-comprovantes',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "manutencoes_comp_select_own" ON storage.objects;
CREATE POLICY "manutencoes_comp_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'manutencoes-comprovantes'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS "manutencoes_comp_insert_own" ON storage.objects;
CREATE POLICY "manutencoes_comp_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'manutencoes-comprovantes'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.veiculos v
      WHERE v.id::text = (storage.foldername(name))[2]
        AND v.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "manutencoes_comp_delete_own" ON storage.objects;
CREATE POLICY "manutencoes_comp_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'manutencoes-comprovantes'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

