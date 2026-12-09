-- Migration: Colunas estruturadas de telemetria do painel em public.abastecimentos
-- e backfill idempotente a partir de observacoes.

ALTER TABLE public.abastecimentos
  ADD COLUMN IF NOT EXISTS pressao_dianteiro_psi numeric(4,1),
  ADD COLUMN IF NOT EXISTS pressao_traseiro_psi numeric(4,1),
  ADD COLUMN IF NOT EXISTS bateria_volts numeric(4,1),
  ADD COLUMN IF NOT EXISTS avg_painel text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'abastecimentos_pressao_dianteiro_check'
      AND conrelid = 'public.abastecimentos'::regclass
  ) THEN
    ALTER TABLE public.abastecimentos
      ADD CONSTRAINT abastecimentos_pressao_dianteiro_check
      CHECK (pressao_dianteiro_psi IS NULL OR (pressao_dianteiro_psi > 0 AND pressao_dianteiro_psi <= 150));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'abastecimentos_pressao_traseiro_check'
      AND conrelid = 'public.abastecimentos'::regclass
  ) THEN
    ALTER TABLE public.abastecimentos
      ADD CONSTRAINT abastecimentos_pressao_traseiro_check
      CHECK (pressao_traseiro_psi IS NULL OR (pressao_traseiro_psi > 0 AND pressao_traseiro_psi <= 150));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'abastecimentos_bateria_volts_check'
      AND conrelid = 'public.abastecimentos'::regclass
  ) THEN
    ALTER TABLE public.abastecimentos
      ADD CONSTRAINT abastecimentos_bateria_volts_check
      CHECK (bateria_volts IS NULL OR (bateria_volts > 0 AND bateria_volts <= 30));
  END IF;
END $$;

DO $$
DECLARE
  rec record;
  v_front numeric(4,1);
  v_rear numeric(4,1);
  v_volts numeric(4,1);
  v_avg text;
  v_pneus_match text[];
  v_volts_match text[];
  v_avg_match text[];
  v_temp_match text[];
  v_clean_obs text;
  v_segments text[];
  v_seg text;
  v_kept text[];
BEGIN
  FOR rec IN
    SELECT id, tipo_combustivel, observacoes, pressao_dianteiro_psi, pressao_traseiro_psi, bateria_volts, avg_painel
    FROM public.abastecimentos
    WHERE observacoes IS NOT NULL
      AND btrim(observacoes) <> ''
  LOOP
    v_front := rec.pressao_dianteiro_psi;
    v_rear := rec.pressao_traseiro_psi;
    v_volts := rec.bateria_volts;
    v_avg := rec.avg_painel;

    v_pneus_match := regexp_match(rec.observacoes, 'Pneus:\s*([0-9]+(?:[.,][0-9]+)?)\s*/\s*([0-9]+(?:[.,][0-9]+)?)\s*psi', 'i');
    IF v_pneus_match IS NOT NULL THEN
      IF v_front IS NULL THEN
        v_front := replace(v_pneus_match[1], ',', '.')::numeric(4,1);
      END IF;
      IF v_rear IS NULL THEN
        v_rear := replace(v_pneus_match[2], ',', '.')::numeric(4,1);
      END IF;
    END IF;

    v_volts_match := regexp_match(rec.observacoes, '([0-9]+(?:[.,][0-9]+)?)\s*V(?:\y|$)', 'i');
    IF v_volts_match IS NOT NULL AND v_volts IS NULL THEN
      v_volts := replace(v_volts_match[1], ',', '.')::numeric(4,1);
    END IF;

    v_avg_match := regexp_match(rec.observacoes, 'AVG\s+Painel:\s*([^|]+)', 'i');
    IF v_avg_match IS NOT NULL AND v_avg IS NULL THEN
      v_avg := btrim(v_avg_match[1]);
    END IF;

    IF v_pneus_match IS NOT NULL OR v_volts_match IS NOT NULL OR v_avg_match IS NOT NULL THEN
      v_temp_match := regexp_match(rec.observacoes, 'Pneus:\s*[0-9]+(?:[.,][0-9]+)?\s*/\s*[0-9]+(?:[.,][0-9]+)?\s*psi\s*\(([^)]+)\)', 'i');

      v_clean_obs := rec.observacoes;
      v_clean_obs := regexp_replace(v_clean_obs, 'Pneus:\s*[0-9]+(?:[.,][0-9]+)?\s*/\s*[0-9]+(?:[.,][0-9]+)?\s*psi(?:\s*\([^)]+\))?', '', 'gi');
      v_clean_obs := regexp_replace(v_clean_obs, 'AVG\s+Painel:\s*[^|]+', '', 'gi');
      v_clean_obs := regexp_replace(v_clean_obs, '[0-9]+(?:[.,][0-9]+)?\s*V(?:\y|$)', '', 'gi');
      IF rec.tipo_combustivel = 'gasolina_premium' THEN
        v_clean_obs := regexp_replace(v_clean_obs, '\mPodium\M', '', 'gi');
      END IF;

      v_segments := regexp_split_to_array(v_clean_obs, '\|');
      v_kept := ARRAY[]::text[];

      IF v_segments IS NOT NULL THEN
        FOREACH v_seg IN ARRAY v_segments LOOP
          v_seg := btrim(regexp_replace(v_seg, '^[\s/|]+|[\s/|]+$', '', 'g'));
          IF v_seg <> '' THEN
            v_kept := array_append(v_kept, v_seg);
          END IF;
        END LOOP;
      END IF;

      IF v_temp_match IS NOT NULL AND btrim(v_temp_match[1]) <> '' THEN
        v_kept := array_append(v_kept, 'Temp. pneus: ' || btrim(v_temp_match[1]));
      END IF;

      IF array_length(v_kept, 1) IS NULL THEN
        v_clean_obs := NULL;
      ELSE
        v_clean_obs := array_to_string(v_kept, ' | ');
      END IF;

      UPDATE public.abastecimentos
      SET
        pressao_dianteiro_psi = v_front,
        pressao_traseiro_psi = v_rear,
        bateria_volts = v_volts,
        avg_painel = v_avg,
        observacoes = v_clean_obs
      WHERE id = rec.id;
    END IF;
  END LOOP;
END $$;

