-- Entrega 1.1: Motor dinâmico de viagem (ETA, fuso horário, perfil de terreno, vínculos, status e autonomia integrada)

ALTER TABLE public.viagens
  ADD COLUMN IF NOT EXISTS velocidade_media_kmh integer DEFAULT 80,
  ADD COLUMN IF NOT EXISTS hora_saida_padrao text,
  ADD COLUMN IF NOT EXISTS evitar_noite boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS modo_chuva boolean DEFAULT false;

ALTER TABLE public.paradas_viagem
  ADD COLUMN IF NOT EXISTS tipo_vinculo text,
  ADD COLUMN IF NOT EXISTS status_parada text DEFAULT 'pendente',
  ADD COLUMN IF NOT EXISTS improvisada boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS tempo_parada_min integer,
  ADD COLUMN IF NOT EXISTS janela_abre text,
  ADD COLUMN IF NOT EXISTS janela_fecha text,
  ADD COLUMN IF NOT EXISTS compromisso_ate text,
  ADD COLUMN IF NOT EXISTS perfil_terreno text,
  ADD COLUMN IF NOT EXISTS fuso_iana text;

ALTER TABLE public.abastecimentos
  ADD COLUMN IF NOT EXISTS parada_id uuid REFERENCES public.paradas_viagem(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_abastecimentos_parada_id
  ON public.abastecimentos (parada_id)
  WHERE parada_id IS NOT NULL;

