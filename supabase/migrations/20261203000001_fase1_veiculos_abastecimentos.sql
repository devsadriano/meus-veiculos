-- Migration inicial Fase 1: Multi-Veículo e Abastecimentos
-- Idempotente: pode ser executada múltiplas vezes sem efeitos colaterais destrutivos.

-- Função utilitária de updated_at com search_path fixo
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. Tabela public.veiculos
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.veiculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('moto', 'carro')),
  apelido text NOT NULL,
  marca text NOT NULL,
  modelo text NOT NULL,
  ano integer CHECK (ano IS NULL OR (ano >= 1900 AND ano <= 2100)),
  placa text,
  capacidade_tanque_litros numeric(5,2) NOT NULL CHECK (capacidade_tanque_litros > 0),
  reserva_litros numeric(5,2) CHECK (reserva_litros IS NULL OR reserva_litros >= 0),
  pressao_dianteiro_psi numeric(4,1) CHECK (pressao_dianteiro_psi IS NULL OR pressao_dianteiro_psi > 0),
  pressao_traseiro_psi numeric(4,1) CHECK (pressao_traseiro_psi IS NULL OR pressao_traseiro_psi > 0),
  data_entrega date,
  data_emissao_nf date,
  modo_uso_severo boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_veiculos_user_id
  ON public.veiculos (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_veiculos_user_default
  ON public.veiculos (user_id)
  WHERE is_default = true;

DROP TRIGGER IF EXISTS trg_veiculos_updated_at ON public.veiculos;
CREATE TRIGGER trg_veiculos_updated_at
  BEFORE UPDATE ON public.veiculos
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.veiculos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "veiculos_select_own" ON public.veiculos;
CREATE POLICY "veiculos_select_own"
  ON public.veiculos
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "veiculos_insert_own" ON public.veiculos;
CREATE POLICY "veiculos_insert_own"
  ON public.veiculos
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "veiculos_update_own" ON public.veiculos;
CREATE POLICY "veiculos_update_own"
  ON public.veiculos
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "veiculos_delete_own" ON public.veiculos;
CREATE POLICY "veiculos_delete_own"
  ON public.veiculos
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 2. Tabela public.abastecimentos
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.abastecimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  viagem_id uuid,
  data_hora timestamptz NOT NULL,
  odo_km integer CHECK (odo_km IS NULL OR odo_km >= 0),
  litros numeric(6,3) CHECK (litros IS NULL OR litros > 0),
  preco_litro numeric(6,3) CHECK (preco_litro IS NULL OR preco_litro > 0),
  valor_pago numeric(8,2) NOT NULL CHECK (valor_pago >= 0),
  tanque_cheio boolean NOT NULL DEFAULT true,
  falta_painel boolean NOT NULL DEFAULT false,
  posto_nome text,
  observacoes text,
  foto_bomba_url text,
  foto_painel_url text,
  sync_status text NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('synced', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abastecimentos_user_veiculo_data
  ON public.abastecimentos (user_id, veiculo_id, data_hora DESC);

CREATE INDEX IF NOT EXISTS idx_abastecimentos_user_veiculo_odo
  ON public.abastecimentos (user_id, veiculo_id, odo_km DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_abastecimentos_viagem_id
  ON public.abastecimentos (viagem_id)
  WHERE viagem_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_abastecimentos_updated_at ON public.abastecimentos;
CREATE TRIGGER trg_abastecimentos_updated_at
  BEFORE UPDATE ON public.abastecimentos
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.abastecimentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "abastecimentos_select_own" ON public.abastecimentos;
CREATE POLICY "abastecimentos_select_own"
  ON public.abastecimentos
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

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
  );

DROP POLICY IF EXISTS "abastecimentos_delete_own" ON public.abastecimentos;
CREATE POLICY "abastecimentos_delete_own"
  ON public.abastecimentos
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. Storage privado (abastecimentos-fotos)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'abastecimentos-fotos',
  'abastecimentos-fotos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "abastecimentos_fotos_select_own" ON storage.objects;
CREATE POLICY "abastecimentos_fotos_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'abastecimentos-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS "abastecimentos_fotos_insert_own" ON storage.objects;
CREATE POLICY "abastecimentos_fotos_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'abastecimentos-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.veiculos v
      WHERE v.id::text = (storage.foldername(name))[2]
        AND v.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "abastecimentos_fotos_update_own" ON storage.objects;
CREATE POLICY "abastecimentos_fotos_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'abastecimentos-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'abastecimentos-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.veiculos v
      WHERE v.id::text = (storage.foldername(name))[2]
        AND v.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "abastecimentos_fotos_delete_own" ON storage.objects;
CREATE POLICY "abastecimentos_fotos_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'abastecimentos-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

