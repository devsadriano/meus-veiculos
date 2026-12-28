-- Adiciona suporte a relato/diário em cada parada e narrativa/história salva na viagem.
ALTER TABLE public.paradas_viagem
  ADD COLUMN IF NOT EXISTS relato text;

ALTER TABLE public.viagens
  ADD COLUMN IF NOT EXISTS historia_gerada text;

