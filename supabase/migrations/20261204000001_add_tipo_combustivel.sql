-- Adiciona tipo_combustivel em public.abastecimentos (idempotente)
ALTER TABLE public.abastecimentos
  ADD COLUMN IF NOT EXISTS tipo_combustivel text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'abastecimentos_tipo_combustivel_check'
      AND conrelid = 'public.abastecimentos'::regclass
  ) THEN
    ALTER TABLE public.abastecimentos
      ADD CONSTRAINT abastecimentos_tipo_combustivel_check
      CHECK (
        tipo_combustivel IS NULL
        OR tipo_combustivel IN (
          'gasolina_comum',
          'gasolina_aditivada',
          'gasolina_premium',
          'etanol'
        )
      );
  END IF;
END $$;

