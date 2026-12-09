-- Adiciona combustíveis aceitos por veículo (por padrão apenas gasolina; veículos flex incluem 'etanol')
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS combustiveis_aceitos text[]
  NOT NULL
  DEFAULT ARRAY['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium']::text[];

UPDATE public.veiculos
SET combustiveis_aceitos = ARRAY['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium']::text[]
WHERE combustiveis_aceitos IS NULL OR cardinality(combustiveis_aceitos) = 0;

