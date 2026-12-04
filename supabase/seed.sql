-- Pré-requisito na migration: `litros` e `preco_litro` devem ser NULLABLE na tabela `abastecimentos`
DO $$
DECLARE
  v_user_id uuid;
  v_veiculo_id uuid := '11111111-1111-4111-8111-111111111700';
BEGIN
  -- Vincula os registros ao primeiro usuário criado no Supabase Auth
  SELECT id INTO v_user_id FROM auth.users ORDER BY created_at ASC LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE NOTICE 'Crie primeiro sua conta no Supabase Auth antes de executar o seed.';
    RETURN;
  END IF;

  -- 1. Veículo inicial: CFMOTO IBEX 700
  INSERT INTO public.veiculos (
    id, user_id, tipo, apelido, marca, modelo,
    capacidade_tanque_litros, reserva_litros,
    pressao_dianteiro_psi, pressao_traseiro_psi,
    data_entrega, is_default
  ) VALUES (
    v_veiculo_id, v_user_id, 'moto', 'IBEX 700', 'CFMOTO', '700MT ADV',
    20.00, 3.20, 32.6, 36.2,
    '2026-08-30', true
  )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Histórico de abastecimentos (#1 ao #8) — Fuso -04:00
  INSERT INTO public.abastecimentos (
    id, user_id, veiculo_id, data_hora, odo_km,
    litros, preco_litro, valor_pago,
    tanque_cheio, falta_painel, posto_nome, observacoes, sync_status
  ) VALUES
    ('20000000-0000-4000-8000-000000000001', v_user_id, v_veiculo_id, '2026-08-30 10:00:00-04', 0,    NULL,   NULL,  139.00, true, false, NULL,           'Retirada da moto (marco inicial 0 km)', 'synced'),
    ('20000000-0000-4000-8000-000000000002', v_user_id, v_veiculo_id, '2026-09-16 07:17:00-04', 244,  17.280, 8.790, 151.95, true, false, 'Posto Tereré', 'Podium | AVG Painel: 6.6 L/100km | Pneus: 35/38 psi', 'synced'),
    ('20000000-0000-4000-8000-000000000003', v_user_id, v_veiculo_id, '2026-09-24 07:10:00-04', 578,  17.910, 8.790, 157.47, true, false, 'Posto Tereré', 'Data aprox. (Setembro) | Podium | AVG Painel: 5.6 L/100km | Pneus: 35/38 psi', 'synced'),
    ('20000000-0000-4000-8000-000000000004', v_user_id, v_veiculo_id, '2026-10-12 07:25:00-04', 809,  16.450, 8.790, 144.61, true, false, NULL,           'Data aprox. (Outubro) | Fim da fase de amaciamento | AVG Painel: 5.7 L/100km | Pneus: 35/38 psi', 'synced'),
    ('20000000-0000-4000-8000-000000000005', v_user_id, v_veiculo_id, '2026-10-26 12:00:00-04', 1023, 17.530, 8.790, 154.07, true, false, NULL,           'Pós-revisão dos 1.000 km | Pneus: 32/38 psi', 'synced'),
    ('20000000-0000-4000-8000-000000000006', v_user_id, v_veiculo_id, '2026-11-08 07:28:00-04', 1261, 15.640, 8.850, 138.41, true, false, 'Posto Tereré', '12.3V | AVG Painel: 5.9 L/100km | Pneus: 34/39 psi (27°C/35°C)', 'synced'),
    ('20000000-0000-4000-8000-000000000007', v_user_id, v_veiculo_id, '2026-11-21 11:29:00-04', 1441, 12.847, 8.850, 113.70, true, false, 'Posto Tereré', '13.0V | AVG Painel: 5.9 L/100km | Pneus: 34/40 psi', 'synced'),
    ('20000000-0000-4000-8000-000000000008', v_user_id, v_veiculo_id, '2026-11-23 07:31:00-04', 1695, 15.415, 8.850, 136.42, true, false, 'Posto Tereré', 'Podium / 14.3V | AVG Painel: 5.8 L/100km | Pneus: 33/39 psi', 'synced')
  ON CONFLICT (id) DO NOTHING;
END $$;

