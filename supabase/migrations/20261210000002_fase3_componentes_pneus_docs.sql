-- Migration Fase 3 (Especialização): Pneus, Componentes de Vida Útil e Seguro/Documentos
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Tabela public.componentes_veiculo (Pneus, Bateria, Relação, Pastilhas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.componentes_veiculo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  tipo_componente text NOT NULL CHECK (tipo_componente IN ('pneu', 'bateria', 'transmissao', 'pastilha_freio')),
  posicao text NOT NULL DEFAULT 'unico' CHECK (posicao IN ('dianteiro', 'traseiro', 'jogo_completo', 'unico')),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'substituido')),
  marca text NOT NULL,
  modelo text,
  especificacao text,
  dot_codigo text,
  data_instalacao date NOT NULL,
  odo_instalacao integer NOT NULL CHECK (odo_instalacao >= 0),
  vida_util_km integer CHECK (vida_util_km IS NULL OR vida_util_km > 0),
  vida_util_meses integer CHECK (vida_util_meses IS NULL OR vida_util_meses > 0),
  garantia_meses integer CHECK (garantia_meses IS NULL OR garantia_meses > 0),
  sulco_atual_mm numeric(4,2) CHECK (sulco_atual_mm IS NULL OR sulco_atual_mm >= 0),
  severo_reduz_metade boolean NOT NULL DEFAULT false,
  valor_pago numeric(10,2) NOT NULL DEFAULT 0 CHECK (valor_pago >= 0),
  data_remocao date,
  odo_remocao integer CHECK (odo_remocao IS NULL OR odo_remocao >= 0),
  motivo_troca text,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_componentes_veiculo_user_veiculo
  ON public.componentes_veiculo (user_id, veiculo_id, status ASC, data_instalacao DESC);

DROP TRIGGER IF EXISTS trg_componentes_veiculo_updated_at ON public.componentes_veiculo;
CREATE TRIGGER trg_componentes_veiculo_updated_at
  BEFORE UPDATE ON public.componentes_veiculo
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.componentes_veiculo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "componentes_veiculo_select_own" ON public.componentes_veiculo;
CREATE POLICY "componentes_veiculo_select_own"
  ON public.componentes_veiculo
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "componentes_veiculo_insert_own" ON public.componentes_veiculo;
CREATE POLICY "componentes_veiculo_insert_own"
  ON public.componentes_veiculo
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

DROP POLICY IF EXISTS "componentes_veiculo_update_own" ON public.componentes_veiculo;
CREATE POLICY "componentes_veiculo_update_own"
  ON public.componentes_veiculo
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

DROP POLICY IF EXISTS "componentes_veiculo_delete_own" ON public.componentes_veiculo;
CREATE POLICY "componentes_veiculo_delete_own"
  ON public.componentes_veiculo
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. Tabela public.documentos_veiculo (Seguro, Assistência 24h, IPVA, CNH)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.documentos_veiculo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('seguro', 'licenciamento', 'ipva', 'garantia_fabrica', 'cnh', 'outro')),
  titulo text NOT NULL,
  entidade text,
  numero_documento text,
  telefone_emergencia text,
  data_inicio date,
  data_vencimento date,
  valor numeric(10,2) CHECK (valor IS NULL OR valor >= 0),
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documentos_veiculo_user_veiculo
  ON public.documentos_veiculo (user_id, veiculo_id, data_vencimento ASC NULLS LAST);

DROP TRIGGER IF EXISTS trg_documentos_veiculo_updated_at ON public.documentos_veiculo;
CREATE TRIGGER trg_documentos_veiculo_updated_at
  BEFORE UPDATE ON public.documentos_veiculo
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.documentos_veiculo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "documentos_veiculo_select_own" ON public.documentos_veiculo;
CREATE POLICY "documentos_veiculo_select_own"
  ON public.documentos_veiculo
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "documentos_veiculo_insert_own" ON public.documentos_veiculo;
CREATE POLICY "documentos_veiculo_insert_own"
  ON public.documentos_veiculo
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

DROP POLICY IF EXISTS "documentos_veiculo_update_own" ON public.documentos_veiculo;
CREATE POLICY "documentos_veiculo_update_own"
  ON public.documentos_veiculo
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

DROP POLICY IF EXISTS "documentos_veiculo_delete_own" ON public.documentos_veiculo;
CREATE POLICY "documentos_veiculo_delete_own"
  ON public.documentos_veiculo
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

