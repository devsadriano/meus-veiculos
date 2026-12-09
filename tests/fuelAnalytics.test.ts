import { describe, expect, it } from 'vitest'
import { computeVehicleAnalytics, type VehicleAnalyticsInput } from '../app/utils/fuelAnalytics'
import { calculateFuelHistory, type FuelEntryRecord } from '../app/utils/fuelCalculations'

const IBEX_ID = '11111111-1111-4111-8111-111111111700'

const ibexVehicle: VehicleAnalyticsInput = {
  id: IBEX_ID,
  apelido: 'IBEX 700',
  capacidade_tanque_litros: 20,
  reserva_litros: 3.2,
}

function makeEntry(overrides: Partial<FuelEntryRecord>): FuelEntryRecord {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    veiculo_id: overrides.veiculo_id ?? IBEX_ID,
    data_hora: overrides.data_hora ?? '2026-11-01T10:00:00-04:00',
    odo_km: overrides.odo_km !== undefined ? overrides.odo_km : 100,
    litros: overrides.litros !== undefined ? overrides.litros : 10,
    preco_litro: overrides.preco_litro !== undefined ? overrides.preco_litro : 8,
    valor_pago: overrides.valor_pago ?? 80,
    tanque_cheio: overrides.tanque_cheio ?? true,
    tipo_combustivel: overrides.tipo_combustivel !== undefined ? overrides.tipo_combustivel : 'gasolina_premium',
    falta_painel: overrides.falta_painel ?? false,
    posto_nome: overrides.posto_nome !== undefined ? overrides.posto_nome : 'Posto Tereré',
    observacoes: overrides.observacoes ?? null,
    foto_bomba_url: null,
    foto_painel_url: null,
    sync_status: 'synced',
    created_at: '2026-11-01T10:00:00Z',
  }
}

const ibexEntries: FuelEntryRecord[] = [
  makeEntry({ id: '1', data_hora: '2026-08-30T10:00:00-04:00', odo_km: 0, litros: null, preco_litro: null, valor_pago: 139.0, posto_nome: null, tipo_combustivel: null }),
  makeEntry({ id: '2', data_hora: '2026-09-16T07:17:00-04:00', odo_km: 244, litros: 17.28, preco_litro: 8.79, valor_pago: 151.95 }),
  makeEntry({ id: '3', data_hora: '2026-09-24T07:10:00-04:00', odo_km: 578, litros: 17.91, preco_litro: 8.79, valor_pago: 157.47 }),
  makeEntry({ id: '4', data_hora: '2026-10-12T07:25:00-04:00', odo_km: 809, litros: 16.45, preco_litro: 8.79, valor_pago: 144.61, posto_nome: null }),
  makeEntry({ id: '5', data_hora: '2026-10-26T12:00:00-04:00', odo_km: 1023, litros: 17.53, preco_litro: 8.79, valor_pago: 154.07, posto_nome: null }),
  makeEntry({ id: '6', data_hora: '2026-11-08T07:28:00-04:00', odo_km: 1261, litros: 15.64, preco_litro: 8.85, valor_pago: 138.41 }),
  makeEntry({ id: '7', data_hora: '2026-11-21T11:29:00-04:00', odo_km: 1441, litros: 12.847, preco_litro: 8.85, valor_pago: 113.7 }),
  makeEntry({ id: '8', data_hora: '2026-11-23T07:31:00-04:00', odo_km: 1695, litros: 15.415, preco_litro: 8.85, valor_pago: 136.42 }),
]

describe('computeVehicleAnalytics', () => {
  it('calcula eficiência, L/100km, autonomia, recordes, meses e ranking de postos da IBEX 700', () => {
    const { items } = calculateFuelHistory(ibexEntries, IBEX_ID)
    const analytics = computeVehicleAnalytics(items, ibexVehicle, {
      period: 'all',
      now: new Date('2026-12-04T12:00:00-04:00'),
    })

    const expectedAvg = 1695 / 113.072
    expect(analytics.totalRegistros).toBe(8)
    expect(analytics.totalAbastecimentos).toBe(7)
    expect(analytics.mediaKmPorL).toBeCloseTo(expectedAvg, 4)
    expect(analytics.mediaLPor100Km).toBeCloseTo(100 / expectedAvg, 4)
    expect(analytics.autonomiaTotalKm).toBeCloseTo(20 * expectedAvg, 2)
    expect(analytics.autonomiaAteReservaKm).toBeCloseTo(16.8 * expectedAvg, 2)
    expect(analytics.tendenciaKmPorL).not.toBeNull()

    expect(analytics.records.longestTrip?.value).toBe(334)
    expect(analytics.records.lowestPrice?.value).toBe(8.79)
    expect(analytics.records.highestPrice?.value).toBe(8.85)
    expect(analytics.records.bestConsumption?.value).toBeCloseTo(334 / 17.91, 4)

    expect(analytics.consumptionSeries).toHaveLength(7)
    expect(analytics.priceSeries).toHaveLength(7)
    expect(analytics.monthlySeries.map((m) => m.key)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11'])

    expect(analytics.stationRanking).toHaveLength(1)
    expect(analytics.stationRanking[0]?.name).toBe('Posto Tereré')
    expect(analytics.stationRanking[0]?.visits).toBe(5)
  })

  it('filtra por período mantendo consumo já calculado de cada trecho', () => {
    const { items } = calculateFuelHistory(ibexEntries, IBEX_ID)
    const analytics30d = computeVehicleAnalytics(items, ibexVehicle, {
      period: '30d',
      now: new Date('2026-12-04T12:00:00-04:00'),
    })

    // De 04/11/2026 em diante entram os registros #6, #7 e #8
    expect(analytics30d.totalAbastecimentos).toBe(3)
    expect(analytics30d.consumptionSeries).toHaveLength(3)
    expect(analytics30d.distanciaMedidaKm).toBe(238 + 180 + 254)
  })

  it('atribui consumo ao combustível queimado no ciclo, sinaliza mistura e elege menor R$/km real', () => {
    const flexEntries: FuelEntryRecord[] = [
      // Marco inicial enchendo com Gasolina Comum
      makeEntry({ id: 'f0', data_hora: '2026-10-01T10:00:00-04:00', odo_km: 0, litros: null, preco_litro: 6.5, valor_pago: 100, tipo_combustivel: 'gasolina_comum' }),
      // Rodou 300 km na Gasolina, chegou no posto e colocou 20 L de Etanol (troca de combustível!)
      makeEntry({ id: 'f1', data_hora: '2026-10-10T10:00:00-04:00', odo_km: 300, litros: 20, preco_litro: 3.8, valor_pago: 76, tipo_combustivel: 'etanol' }),
      // Rodou 220 km no Etanol, encheu novamente com 20 L de Etanol => 11 km/L real no Etanol!
      makeEntry({ id: 'f2', data_hora: '2026-10-20T10:00:00-04:00', odo_km: 520, litros: 20, preco_litro: 3.8, valor_pago: 76, tipo_combustivel: 'etanol' }),
    ]

    const { items } = calculateFuelHistory(flexEntries, IBEX_ID)
    const analytics = computeVehicleAnalytics(items, ibexVehicle, {
      period: 'all',
      now: new Date('2026-11-01T10:00:00-04:00'),
    })

    const etanol = analytics.fuelBreakdown.find((f) => f.key === 'etanol')
    const gas = analytics.fuelBreakdown.find((f) => f.key === 'gasolina_comum')

    expect(items[1]?.trocaCombustivel).toBe(true)
    expect(items[1]?.combustivelConsumido).toBe('gasolina_comum')
    expect(gas?.mediaKmPorL).toBeCloseTo(15, 4)
    expect(etanol?.mediaKmPorL).toBeCloseTo(11, 4)
    expect(etanol?.custoPorKm).toBeLessThan(gas?.custoPorKm ?? Infinity)
    expect(etanol?.isMostEconomical).toBe(true)
    expect(gas?.isMostEconomical).toBe(false)
  })

  it('classifica parciais de combustíveis diferentes no ciclo como Mistura / Transição', () => {
    const mixedCycleEntries: FuelEntryRecord[] = [
      makeEntry({ id: 'm0', data_hora: '2026-10-01T10:00:00-04:00', odo_km: 0, litros: null, preco_litro: 6.0, valor_pago: 100, tipo_combustivel: 'gasolina_comum' }),
      makeEntry({ id: 'm1', data_hora: '2026-10-05T10:00:00-04:00', odo_km: 120, litros: 10, preco_litro: 3.8, valor_pago: 38, tanque_cheio: false, tipo_combustivel: 'etanol' }),
      makeEntry({ id: 'm2', data_hora: '2026-10-10T10:00:00-04:00', odo_km: 370, litros: 15, preco_litro: 6.0, valor_pago: 90, tanque_cheio: true, tipo_combustivel: 'gasolina_comum' }),
    ]

    const { items } = calculateFuelHistory(mixedCycleEntries, IBEX_ID)
    const analytics = computeVehicleAnalytics(items, ibexVehicle, {
      period: 'all',
      now: new Date('2026-11-01T10:00:00-04:00'),
    })

    const mistura = analytics.fuelBreakdown.find((f) => f.key === 'mistura')
    expect(items[2]?.isMisturaCombustivel).toBe(true)
    expect(mistura?.label).toBe('Mistura / Transição')
    expect(mistura?.mediaKmPorL).toBeCloseTo(370 / 25, 4)
  })

  it('lida com estado vazio sem gerar NaN ou Infinity', () => {
    const analytics = computeVehicleAnalytics([], ibexVehicle, { period: 'all' })
    expect(analytics.totalRegistros).toBe(0)
    expect(analytics.mediaKmPorL).toBeNull()
    expect(analytics.autonomiaTotalKm).toBeNull()
    expect(analytics.gastoMedioMensal).toBe(0)
    expect(analytics.consumptionSeries).toEqual([])
    expect(analytics.monthlySeries).toEqual([])
  })
})

