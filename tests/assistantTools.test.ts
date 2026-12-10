import { describe, expect, it } from 'vitest'
import type { FuelEntryRecord } from '~/utils/fuelCalculations'
import {
  executeAssistantTool,
  toolAnalisarPeriodoOuResumo,
  toolAnalisarUltimosAbastecimentos,
  toolCompararPostosECombustiveis,
  toolCompararVeiculos,
  type AssistantDataContext,
  type AssistantVehicleRow,
} from '../server/utils/assistantTools'

function makeVehicle(overrides: Partial<AssistantVehicleRow> = {}): AssistantVehicleRow {
  return {
    id: 'v-ibex',
    user_id: 'u-1',
    tipo: 'moto',
    apelido: 'IBEX 700',
    marca: 'CFMOTO',
    modelo: '700MT ADV',
    ano: 2026,
    placa: 'ABC1D23',
    capacidade_tanque_litros: 20,
    combustiveis_aceitos: ['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium'],
    reserva_litros: 3.2,
    pressao_dianteiro_psi: 32.6,
    pressao_traseiro_psi: 36.2,
    data_entrega: null,
    data_emissao_nf: null,
    modo_uso_severo: false,
    is_default: true,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-01T10:00:00Z',
    ...overrides,
  }
}

function makeEntry(overrides: Partial<FuelEntryRecord> = {}): FuelEntryRecord {
  return {
    id: 'e-1',
    veiculo_id: 'v-ibex',
    data_hora: '2026-02-01T10:00:00Z',
    odo_km: 1000,
    litros: 10,
    preco_litro: 6.0,
    valor_pago: 60.0,
    tanque_cheio: true,
    tipo_combustivel: 'gasolina_comum',
    falta_painel: false,
    posto_nome: 'Posto Alpha',
    observacoes: null,
    foto_bomba_url: null,
    foto_painel_url: null,
    sync_status: 'synced',
    created_at: '2026-02-01T10:00:00Z',
    ...overrides,
  }
}

function buildSampleContext(): AssistantDataContext {
  const vehicles = [
    makeVehicle(),
    makeVehicle({
      id: 'v-carro',
      tipo: 'carro',
      apelido: 'Tracker',
      marca: 'Chevrolet',
      modelo: 'Tracker',
      capacidade_tanque_litros: 44,
      reserva_litros: 6,
      is_default: false,
    }),
  ]

  const entries: FuelEntryRecord[] = [
    // Marco inicial (0 km)
    makeEntry({
      id: 'e-0',
      data_hora: '2026-01-01T08:00:00Z',
      odo_km: 0,
      litros: null,
      preco_litro: null,
      valor_pago: 0,
      posto_nome: null,
    }),
    // #1: 200 km, 10 L => 20.00 km/L
    makeEntry({
      id: 'e-1',
      data_hora: '2026-01-10T10:00:00Z',
      odo_km: 200,
      litros: 10,
      preco_litro: 6.0,
      valor_pago: 60,
      posto_nome: 'Posto Alpha',
      tipo_combustivel: 'gasolina_comum',
    }),
    // #2: 420 km, 10 L => 220 km / 10 L = 22.00 km/L
    makeEntry({
      id: 'e-2',
      data_hora: '2026-01-20T10:00:00Z',
      odo_km: 420,
      litros: 10,
      preco_litro: 6.2,
      valor_pago: 62,
      posto_nome: 'Posto Beta',
      tipo_combustivel: 'gasolina_aditivada',
    }),
    // #3: parcial 5 L (não calcula isolado)
    makeEntry({
      id: 'e-3',
      data_hora: '2026-02-01T10:00:00Z',
      odo_km: 520,
      litros: 5,
      preco_litro: 6.4,
      valor_pago: 32,
      tanque_cheio: false,
      posto_nome: 'Posto Beta',
      tipo_combustivel: 'gasolina_aditivada',
    }),
    // #4: 750 km, 10 L cheio => consolida (750 - 420) = 330 km / (5 + 10 = 15 L) = 22.00 km/L
    makeEntry({
      id: 'e-4',
      data_hora: '2026-02-10T10:00:00Z',
      odo_km: 750,
      litros: 10,
      preco_litro: 6.5,
      valor_pago: 65,
      tanque_cheio: true,
      posto_nome: 'Posto Alpha',
      tipo_combustivel: 'gasolina_comum',
    }),
    // Outro veículo: marco + 1 abastecimento (400 km / 32 L = 12.50 km/L)
    makeEntry({
      id: 'c-0',
      veiculo_id: 'v-carro',
      data_hora: '2026-01-05T08:00:00Z',
      odo_km: 0,
      litros: null,
      preco_litro: null,
      valor_pago: 0,
    }),
    makeEntry({
      id: 'c-1',
      veiculo_id: 'v-carro',
      data_hora: '2026-02-05T08:00:00Z',
      odo_km: 400,
      litros: 32,
      preco_litro: 6.0,
      valor_pago: 192,
    }),
  ]

  return {
    vehicles,
    entries,
    activeVehicleId: 'v-ibex',
  }
}

describe('assistantTools', () => {
  it('calcula média ponderada correta dos últimos 3 abastecimentos incluindo parcial consolidado', () => {
    const ctx = buildSampleContext()
    const result = toolAnalisarUltimosAbastecimentos(ctx, { quantidade: 3 }) as {
      veiculo: { apelido: string }
      quantidade_encontrada: number
      resumo_recorte: {
        distancia_medida_km: number
        total_litros: number
        total_gasto: number
        media_real_km_por_l: number
        abastecimentos_parciais: number
      }
      comparacao_com_historico_geral: {
        media_geral_km_por_l: number
      }
    }

    expect(result.veiculo.apelido).toBe('IBEX 700')
    expect(result.quantidade_encontrada).toBe(3)
    // Últimos 3: #2 (220km/10L), #3 (parcial 5L), #4 (consolida #3+#4 => 330km/15L)
    // Total ponderado no recorte: (220 + 330) / (10 + 15) = 550 / 25 = 22.00 km/L
    expect(result.resumo_recorte.distancia_medida_km).toBe(550)
    expect(result.resumo_recorte.total_litros).toBe(25)
    expect(result.resumo_recorte.total_gasto).toBe(159)
    expect(result.resumo_recorte.media_real_km_por_l).toBe(22)
    expect(result.resumo_recorte.abastecimentos_parciais).toBe(1)
    // Média geral da IBEX: 750 / 35 = 21.43 km/L
    expect(result.comparacao_com_historico_geral.media_geral_km_por_l).toBe(21.43)
  })

  it('filtra por intervalo de datas respeitando o fuso horário local do usuário', () => {
    const ctx = buildSampleContext()
    // 2026-02-01T22:30:00-04:00 equivale a 2026-02-02T02:30:00Z em UTC, mas é dia 01/02 no Brasil (-04:00)
    ctx.entries.push(
      makeEntry({
        id: 'e-night',
        data_hora: '2026-02-01T22:30:00-04:00',
        odo_km: 560,
        litros: 5,
        valor_pago: 32,
        tanque_cheio: false,
      }),
    )
    ctx.timeZone = 'America/Campo_Grande'

    const result = toolAnalisarPeriodoOuResumo(ctx, {
      data_inicio: '2026-02-01',
      data_fim: '2026-02-01',
    }) as {
      resumo: {
        quantidade_abastecimentos: number
      }
    }

    expect(result.resumo.quantidade_abastecimentos).toBe(2)
  })

  it('filtra por intervalo de datas em analisar_periodo_ou_resumo', () => {
    const ctx = buildSampleContext()
    const result = toolAnalisarPeriodoOuResumo(ctx, {
      data_inicio: '2026-02-01',
      data_fim: '2026-02-28',
    }) as {
      resumo: {
        quantidade_abastecimentos: number
        total_litros: number
        total_gasto: number
        media_real_km_por_l: number
      }
    }

    expect(result.resumo.quantidade_abastecimentos).toBe(2)
    expect(result.resumo.total_litros).toBe(15)
    expect(result.resumo.total_gasto).toBe(97)
    expect(result.resumo.media_real_km_por_l).toBe(22)
  })

  it('compara postos e combustíveis de um veículo específico por apelido', () => {
    const ctx = buildSampleContext()
    const result = toolCompararPostosECombustiveis(ctx, { veiculo_apelido: 'ibex' }) as {
      veiculo: string
      ranking_postos: Array<{ posto: string; visitas: number }>
      comparativo_combustiveis: Array<{ combustivel: string; abastecimentos: number }>
    }

    expect(result.veiculo).toBe('IBEX 700')
    expect(result.ranking_postos.length).toBe(2)
    expect(result.comparativo_combustiveis.length).toBe(2)
  })

  it('compara todos os veículos da Garagem', () => {
    const ctx = buildSampleContext()
    const result = toolCompararVeiculos(ctx) as {
      total_veiculos: number
      veiculos: Array<{ apelido: string; media_km_por_l: number }>
    }

    expect(result.total_veiculos).toBe(2)
    expect(result.veiculos[0]?.apelido).toBe('IBEX 700')
    expect(result.veiculos[1]?.apelido).toBe('Tracker')
    expect(result.veiculos[1]?.media_km_por_l).toBe(12.5)
  })

  it('despacha ferramenta via executeAssistantTool e trata nome desconhecido', () => {
    const ctx = buildSampleContext()
    const ok = executeAssistantTool('listar_veiculos_garagem', {}, ctx) as { total_veiculos: number }
    const unknown = executeAssistantTool('nao_existe', {}, ctx) as { erro: string }

    expect(ok.total_veiculos).toBe(2)
    expect(unknown.erro).toContain('Ferramenta desconhecida')
  })

  it('retorna status de manutenção e odômetro unificado via obter_status_manutencao', () => {
    const ctx: AssistantDataContext = {
      ...buildSampleContext(),
      maintenancePlans: [
        {
          id: 'p1',
          user_id: 'u-1',
          veiculo_id: 'v-ibex',
          nome: 'Revisão Garantia',
          categoria: 'revisao',
          tipo_regra: 'marco_fixo',
          primeiro_marco_km: 1000,
          intervalo_km: 5000,
          tolerancia_primeiro_km: 100,
          tolerancia_km: 500,
          primeiro_prazo_meses: 3,
          tolerancia_primeiro_dias: 9,
          intervalo_meses: 6,
          tolerancia_dias: 18,
          severo_reduz_metade: false,
          especificacao: null,
          ativo: true,
          ordem: 1,
          created_at: '2026-01-01T10:00:00Z',
          updated_at: '2026-01-01T10:00:00Z',
        },
      ],
      maintenances: [
        {
          id: 'm1',
          user_id: 'u-1',
          veiculo_id: 'v-ibex',
          plano_id: 'p1',
          titulo: 'Revisão 1.000 km',
          tipo: 'revisao_garantia',
          categoria: 'revisao',
          marco_km: 1000,
          data_realizacao: '2026-02-12',
          odo_km: 1020,
          valor_total: 400,
          oficina_nome: 'CFMOTO',
          garantia_carimbada: true,
          observacoes: null,
          comprovante_url: null,
          created_at: '2026-02-12T10:00:00Z',
          updated_at: '2026-02-12T10:00:00Z',
        },
      ],
    }

    const res = executeAssistantTool('obter_status_manutencao', {}, ctx) as {
      veiculo: string
      odometro_atual_km: number
      resumo: { total_registros: number; total_gasto: number }
      alertas_plano: Array<{ proximo_marco_km: number }>
    }

    expect(res.veiculo).toBe('IBEX 700')
    expect(res.odometro_atual_km).toBe(1020)
    expect(res.resumo.total_registros).toBe(1)
    expect(res.resumo.total_gasto).toBe(400)
    expect(res.alertas_plano[0]?.proximo_marco_km).toBe(5000)
  })
})

