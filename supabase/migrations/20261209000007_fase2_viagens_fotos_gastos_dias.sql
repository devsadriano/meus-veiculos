-- Migration Fase 2 (Pacotes 1 + 2):
-- Dias/paradas intermediárias, fotos de viagem (check-in + álbum),
-- bucket privado viagens-fotos e outros gastos da viagem.
-- Idempotente: segura para reexecução.

-- ============================================================================
-- 1. Evoluir public.paradas_viagem (dia_numero e local_busca)
-- ============================================================================
ALTER TABLE public.paradas_viagem
  ADD COLUMN IF NOT EXISTS dia_numero integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS local_busca text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'paradas_viagem_dia_numero_check'
      AND conrelid = 'public.paradas_viagem'::regclass
  ) THEN
    ALTER TABLE public.paradas_viagem
      ADD CONSTRAINT paradas_viagem_dia_numero_check
      CHECK (dia_numero >= 1 AND dia_numero <= 365);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_paradas_viagem_dia_ordem
  ON public.paradas_viagem (viagem_id, dia_numero ASC, ordem ASC, created_at ASC);

-- ============================================================================
-- 2. Tabela public.fotos_viagem (check-in de parada + fotos livres)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.fotos_viagem (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  viagem_id uuid NOT NULL REFERENCES public.viagens(id) ON DELETE CASCADE,
  parada_id uuid REFERENCES public.paradas_viagem(id) ON DELETE SET NULL,
  foto_url text NOT NULL,
  legenda text,
  capturada_em timestamptz NOT NULL DEFAULT now(),
  latitude numeric(9,6),
  longitude numeric(9,6),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fotos_viagem_viagem_capturada
  ON public.fotos_viagem (viagem_id, capturada_em ASC);

CREATE INDEX IF NOT EXISTS idx_fotos_viagem_parada
  ON public.fotos_viagem (parada_id)
  WHERE parada_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fotos_viagem_user
  ON public.fotos_viagem (user_id, viagem_id);

ALTER TABLE public.fotos_viagem ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fotos_viagem_select_own" ON public.fotos_viagem;
CREATE POLICY "fotos_viagem_select_own"
  ON public.fotos_viagem
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "fotos_viagem_insert_own" ON public.fotos_viagem;
CREATE POLICY "fotos_viagem_insert_own"
  ON public.fotos_viagem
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
    AND (
      parada_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.paradas_viagem pv
        WHERE pv.id = parada_id
          AND pv.viagem_id = viagem_id
          AND pv.user_id = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "fotos_viagem_update_own" ON public.fotos_viagem;
CREATE POLICY "fotos_viagem_update_own"
  ON public.fotos_viagem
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
    AND (
      parada_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.paradas_viagem pv
        WHERE pv.id = parada_id
          AND pv.viagem_id = viagem_id
          AND pv.user_id = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "fotos_viagem_delete_own" ON public.fotos_viagem;
CREATE POLICY "fotos_viagem_delete_own"
  ON public.fotos_viagem
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. Storage privado (viagens-fotos)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'viagens-fotos',
  'viagens-fotos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "viagens_fotos_select_own" ON storage.objects;
CREATE POLICY "viagens_fotos_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'viagens-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS "viagens_fotos_insert_own" ON storage.objects;
CREATE POLICY "viagens_fotos_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'viagens-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id::text = (storage.foldername(name))[2]
        AND vg.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "viagens_fotos_update_own" ON storage.objects;
CREATE POLICY "viagens_fotos_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'viagens-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'viagens-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.viagens vg
      WHERE vg.id::text = (storage.foldername(name))[2]
        AND vg.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "viagens_fotos_delete_own" ON storage.objects;
CREATE POLICY "viagens_fotos_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'viagens-fotos'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ============================================================================
-- 4. Tabela public.gastos_viagem (pedágio, hospedagem, alimentação, etc.)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gastos_viagem (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  viagem_id uuid NOT NULL REFERENCES public.viagens(id) ON DELETE CASCADE,
  parada_id uuid REFERENCES public.paradas_viagem(id) ON DELETE SET NULL,
  categoria text NOT NULL DEFAULT 'outros' CHECK (
    categoria IN ('pedagio', 'hospedagem', 'alimentacao', 'manutencao', 'passeio', 'outros')
  ),
  descricao text NOT NULL,
  valor numeric(8,2) NOT NULL CHECK (valor >= 0),
  data_hora timestamptz NOT NULL DEFAULT now(),
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gastos_viagem_viagem_data
  ON public.gastos_viagem (viagem_id, data_hora DESC);

CREATE INDEX IF NOT EXISTS idx_gastos_viagem_user
  ON public.gastos_viagem (user_id, viagem_id);

DROP TRIGGER IF EXISTS trg_gastos_viagem_updated_at ON public.gastos_viagem;
CREATE TRIGGER trg_gastos_viagem_updated_at
  BEFORE UPDATE ON public.gastos_viagem
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.gastos_viagem ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gastos_viagem_select_own" ON public.gastos_viagem;
CREATE POLICY "gastos_viagem_select_own"
  ON public.gastos_viagem
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "gastos_viagem_insert_own" ON public.gastos_viagem;
CREATE POLICY "gastos_viagem_insert_own"
  ON public.gastos_viagem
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

DROP POLICY IF EXISTS "gastos_viagem_update_own" ON public.gastos_viagem;
CREATE POLICY "gastos_viagem_update_own"
  ON public.gastos_viagem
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

DROP POLICY IF EXISTS "gastos_viagem_delete_own" ON public.gastos_viagem;
CREATE POLICY "gastos_viagem_delete_own"
  ON public.gastos_viagem
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

