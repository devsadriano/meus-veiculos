-- Migration: Datas planejadas em viagens/paradas + preferência de push para lembretes de viagem
-- Idempotente: segura para reexecução.

ALTER TABLE public.viagens
  ADD COLUMN IF NOT EXISTS data_prevista_inicio date;

ALTER TABLE public.viagens
  ADD COLUMN IF NOT EXISTS data_prevista_fim date;

CREATE INDEX IF NOT EXISTS idx_viagens_planned_dates
  ON public.viagens (user_id, veiculo_id, status, data_prevista_inicio);

ALTER TABLE public.paradas_viagem
  ADD COLUMN IF NOT EXISTS data_prevista date;

ALTER TABLE public.paradas_viagem
  ADD COLUMN IF NOT EXISTS horario_previsto text;

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS viagens_lembretes boolean NOT NULL DEFAULT true;

