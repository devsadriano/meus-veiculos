import { describe, expect, it } from 'vitest'
import type { FuelEntryRecord } from '../app/utils/fuelCalculations'
import {
  calculateTripMetrics,
  getChecklistCategoryLabel,
  getDefaultChecklistPreset,
  getStopTypeLabel,
  getTripStatusLabel,
  type TripChecklistRecord,
  type TripStopRecord,
} from '../app/utils/tripHelpers'

function makeFuel(overrides: Partial<FuelEntryRecord>): FuelEntryRecord {
  return {
    id: overrides.id ?? 'f1',
    veiculo_id: 'v1',
    viagem_id: overrides.viagem_id ?? 't1',
    data_hora: overrides.data_hora ?? '2026-12-10T10:00:00Z',
    odo_km: overrides.odo_km ?? 2000,
    litros: overrides.litros ?? 15,
    preco_litro: overrides.preco_litro ?? 6,
    valor_pago: overrides.valor_pago ?? 90,
    tanque_cheio: true,
    tipo_combustivel: 'gasolina_comum',
    falta_painel: false,
    posto_nome: 'Posto',
    observacoes: null,
    foto_bomba_url: null,
    foto_painel_url: null,
    sync_status: 'synced',
    created_at: '2026-12-10T10:00:00Z',
  }
}

describe('tripHelpers labels e presets', () => {
  it('retorna labels em português para status, parada e categoria', () => {
    expect(getTripStatusLabel('planejada')).toBe('Planejada')
    expect(getTripStatusLabel('em_andamento')).toBe('Em andamento')
    expect(getTripStatusLabel('concluida')).toBe('Concluída')
    expect(getStopTypeLabel('abastecimento')).toBe('Abastecimento')
    expect(getChecklistCategoryLabel('moto_veiculo')).toBe('Veículo')
  })

  it('gera presets distintos para moto e carro', () => {
    const moto = getDefaultChecklistPreset('moto')
    const carro = getDefaultChecklistPreset('carro')
    expect(moto.length).toBeGreaterThanOrEqual(5)
    expect(carro.length).toBeGreaterThanOrEqual(5)
    expect(moto.some((i) => i.titulo.toLowerCase().includes('corrente'))).toBe(true)
    expect(carro.some((i) => i.titulo.toLowerCase().includes('estepe'))).toBe(true)
  })
})

describe('calculateTripMetrics', () => {
  it('calcula distância, consumo médio, custo por km e progresso', () => {
    const entries: FuelEntryRecord[] = [
      makeFuel({ id: 'f1', odo_km: 2150, litros: 10, valor_pago: 60 }),
      makeFuel({ id: 'f2', odo_km: 2400, litros: 15, valor_pago: 90 }),
    ]

    const stops: TripStopRecord[] = [
      {
        id: 's1',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        ordem: 1,
        titulo: 'Saída',
        tipo: 'saida',
        km_previsto: 0,
        checkin_em: '2026-12-10T07:00:00Z',
        checkin_odo_km: 2000,
        latitude: null,
        longitude: null,
        observacoes: null,
        created_at: '2026-12-10T07:00:00Z',
        updated_at: '2026-12-10T07:00:00Z',
      },
      {
        id: 's2',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        ordem: 2,
        titulo: 'Chegada',
        tipo: 'chegada',
        km_previsto: 500,
        checkin_em: null,
        checkin_odo_km: null,
        latitude: null,
        longitude: null,
        observacoes: null,
        created_at: '2026-12-10T07:00:00Z',
        updated_at: '2026-12-10T07:00:00Z',
      },
    ]

    const checklist: TripChecklistRecord[] = [
      {
        id: 'c1',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        categoria: 'documentos',
        titulo: 'CNH',
        concluido: true,
        ordem: 1,
        created_at: '2026-12-10T07:00:00Z',
        updated_at: '2026-12-10T07:00:00Z',
      },
      {
        id: 'c2',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        categoria: 'moto_veiculo',
        titulo: 'Pneus',
        concluido: false,
        ordem: 2,
        created_at: '2026-12-10T07:00:00Z',
        updated_at: '2026-12-10T07:00:00Z',
      },
    ]

    const metrics = calculateTripMetrics(
      { odo_inicio: 1900, odo_fim: 2400, km_estimado: 500 },
      entries,
      stops,
      checklist,
    )

    expect(metrics.distanciaKm).toBe(500)
    expect(metrics.totalLitros).toBe(25)
    expect(metrics.totalGasto).toBe(150)
    expect(metrics.precoMedioLitro).toBe(6)
    expect(metrics.mediaKmPorL).toBe(20)
    expect(metrics.custoPorKm).toBe(0.3)
    expect(metrics.paradasConcluidas).toBe(1)
    expect(metrics.totalParadas).toBe(2)
    expect(metrics.checklistConcluidos).toBe(1)
    expect(metrics.totalChecklist).toBe(2)
    expect(metrics.checklistPercent).toBe(50)
  })
})

