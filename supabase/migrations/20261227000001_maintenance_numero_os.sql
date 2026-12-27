-- Adiciona campo oficial de Número da Ordem de Serviço (O.S.) no registro de manutenções/revisões
ALTER TABLE public.manutencoes
  ADD COLUMN IF NOT EXISTS numero_os text;

COMMENT ON COLUMN public.manutencoes.numero_os IS
  'Número da Ordem de Serviço (O.S.) registrada pela concessionária/oficina no Termo de Garantia.';

