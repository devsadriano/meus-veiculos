-- Script de referência para habilitar agendamento por horário preferido no Supabase (pg_cron + pg_net)
-- Execute no SQL Editor do Supabase após fazer deploy do app com CRON_SECRET e SUPABASE_SECRET_KEY configurados.
--
-- Substitua <SEU-DOMINIO> pela URL de produção (ex.: meus-veiculos.vercel.app)
-- e <SEU-CRON-SECRET> pelo mesmo valor de CRON_SECRET definido nas variáveis de ambiente.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove job anterior se existir
SELECT cron.unschedule('meus-veiculos-push-hourly')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'meus-veiculos-push-hourly'
);

-- Executa de hora em hora (minuto 0) respeitando o horário preferido de cada cliente
SELECT cron.schedule(
  'meus-veiculos-push-hourly',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://meus-veiculos-eta.vercel.app/api/push/process-daily?mode=hourly',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <SEU-CRON-SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);

