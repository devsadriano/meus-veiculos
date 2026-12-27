import { describe, expect, it } from 'vitest'
import {
  calculateFuelHistory,
  estimateFuelPreview,
  extractRecentStations,
  findChronologicalOdoBounds,
  findLastFuelType,
  findLastPriceForFuel,
  getFuelTypeLabel,
  parseOdoKmInput,
  parsePtBrNumber,
  recalculateFuelTriangle,
  suggestTankFillStatus,
  validateFuelEntry,
  type FuelEntryRecord,
  type VehicleCapacityInfo,
} from '../app/utils/fuelCalculations'

const IBEX_ID = '11111111-1111-4111-8111-111111111700'
const CAR_ID = '22222222-2222-4222-8222-222222222001'

const ibexVehicle: VehicleCapacityInfo = {
  id: IBEX_ID,
  apelido: 'IBEX 700',
  tipo: 'moto',
  capacidade_tanque_litros: 20,
}

const carVehicle: VehicleCapacityInfo = {
  id: CAR_ID,
  apelido: 'Corolla',
  tipo: 'carro',
  capacidade_tanque_litros: 50,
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
    tipo_combustivel: overrides.tipo_combustivel ?? null,
    falta_painel: overrides.falta_painel ?? false,
    posto_nome: overrides.posto_nome ?? 'Posto Teste',
    observacoes: overrides.observacoes ?? null,
    foto_bomba_url: overrides.foto_bomba_url ?? null,
    foto_painel_url: overrides.foto_painel_url ?? null,
    sync_status: overrides.sync_status ?? 'synced',
    created_at: overrides.created_at ?? '2026-11-01T10:00:00Z',
  }
}

const ibexSeedEntries: FuelEntryRecord[] = [
  makeEntry({ id: '1', data_hora: '2026-08-30T10:00:00-04:00', odo_km: 0, litros: null, preco_litro: null, valor_pago: 139.0 }),
  makeEntry({ id: '2', data_hora: '2026-09-16T07:17:00-04:00', odo_km: 244, litros: 17.28, preco_litro: 8.79, valor_pago: 151.95 }),
  makeEntry({ id: '3', data_hora: '2026-09-24T07:10:00-04:00', odo_km: 578, litros: 17.91, preco_litro: 8.79, valor_pago: 157.47 }),
  makeEntry({ id: '4', data_hora: '2026-10-12T07:25:00-04:00', odo_km: 809, litros: 16.45, preco_litro: 8.79, valor_pago: 144.61 }),
  makeEntry({ id: '5', data_hora: '2026-10-26T12:00:00-04:00', odo_km: 1023, litros: 17.53, preco_litro: 8.79, valor_pago: 154.07 }),
  makeEntry({ id: '6', data_hora: '2026-11-08T07:28:00-04:00', odo_km: 1261, litros: 15.64, preco_litro: 8.85, valor_pago: 138.41 }),
  makeEntry({ id: '7', data_hora: '2026-11-21T11:29:00-04:00', odo_km: 1441, litros: 12.847, preco_litro: 8.85, valor_pago: 113.7 }),
  makeEntry({ id: '8', data_hora: '2026-11-23T07:31:00-04:00', odo_km: 1695, litros: 15.415, preco_litro: 8.85, valor_pago: 136.42 }),
]

describe('calculateFuelHistory', () => {
  it('calcula corretamente o histórico completo #1 a #8 da IBEX 700', () => {
    const result = calculateFuelHistory(ibexSeedEntries, IBEX_ID)

    expect(result.summary.totalRegistros).toBe(8)
    expect(result.summary.primeiroOdoKm).toBe(0)
    expect(result.summary.ultimoOdoKm).toBe(1695)
    expect(result.summary.distanciaTotalKm).toBe(1695)
    expect(result.summary.totalLitros).toBeCloseTo(113.072, 3)
    expect(result.summary.mediaGeralKmPorL).toBeCloseTo(1695 / 113.072, 4)

    // Marco inicial (#1) não gera consumo isolado
    expect(result.items[0]?.isMarcoInicial).toBe(true)
    expect(result.items[0]?.kmPorLitro).toBeNull()

    // Trecho #2: 244 km / 17.28 L
    expect(result.items[1]?.distanciaKm).toBe(244)
    expect(result.items[1]?.kmPorLitro).toBeCloseTo(244 / 17.28, 4)

    // Trecho #8: (1695 - 1441) / 15.415
    expect(result.items[7]?.distanciaKm).toBe(254)
    expect(result.items[7]?.kmPorLitro).toBeCloseTo(254 / 15.415, 4)
  })

  it('isola estritamente os lançamentos por veiculo_id', () => {
    const mixed = [
      ...ibexSeedEntries,
      makeEntry({
        id: 'car-1',
        veiculo_id: CAR_ID,
        data_hora: '2026-11-25T10:00:00-04:00',
        odo_km: 50000,
        litros: 42,
        valor_pago: 260,
      }),
    ]

    const result = calculateFuelHistory(mixed, IBEX_ID)
    expect(result.summary.totalRegistros).toBe(8)
    expect(result.summary.ultimoOdoKm).toBe(1695)
  })

  it('consolida tanque parcial no próximo tanque cheio do mesmo veículo', () => {
    const entries: FuelEntryRecord[] = [
      makeEntry({ id: 'a', data_hora: '2026-12-01T08:00:00-04:00', odo_km: 1000, litros: null, valor_pago: 100 }),
      makeEntry({ id: 'b', data_hora: '2026-12-02T08:00:00-04:00', odo_km: 1120, litros: 5, valor_pago: 40, tanque_cheio: false }),
      makeEntry({ id: 'c', data_hora: '2026-12-03T08:00:00-04:00', odo_km: 1300, litros: 15, valor_pago: 120, tanque_cheio: true }),
    ]

    const result = calculateFuelHistory(entries, IBEX_ID)

    expect(result.items[1]?.kmPorLitro).toBeNull()
    expect(result.items[2]?.consolidouRegistros).toBe(true)
    expect(result.items[2]?.distanciaKm).toBe(300)
    expect(result.items[2]?.litrosConsolidados).toBe(20)
    expect(result.items[2]?.kmPorLitro).toBeCloseTo(15, 4)
    expect(result.items[2]?.custoPorKm).toBeCloseTo(160 / 300, 4)
    expect(result.summary.temParcialPendente).toBe(false)
  })

  it('degrada graciosamente quando falta painel e recalcula ao preencher odo_km depois', () => {
    const missingOdoEntry = makeEntry({
      id: 'b',
      data_hora: '2026-12-02T08:00:00-04:00',
      odo_km: null,
      falta_painel: true,
      litros: 10,
      valor_pago: 80,
      tanque_cheio: true,
    })

    const initialEntries: FuelEntryRecord[] = [
      makeEntry({ id: 'a', data_hora: '2026-12-01T08:00:00-04:00', odo_km: 1000, litros: null, valor_pago: 100 }),
      missingOdoEntry,
      makeEntry({ id: 'c', data_hora: '2026-12-03T08:00:00-04:00', odo_km: 1300, litros: 10, valor_pago: 80, tanque_cheio: true }),
    ]

    const beforeFix = calculateFuelHistory(initialEntries, IBEX_ID)
    expect(beforeFix.summary.pendentesFaltaPainel).toBe(1)
    expect(beforeFix.items[1]?.kmPorLitro).toBeNull()
    expect(beforeFix.items[2]?.consolidouRegistros).toBe(true)
    expect(beforeFix.items[2]?.distanciaKm).toBe(300)
    expect(beforeFix.items[2]?.kmPorLitro).toBeCloseTo(15, 4)

    const fixedEntries: FuelEntryRecord[] = [
      initialEntries[0]!,
      { ...missingOdoEntry, odo_km: 1160, falta_painel: false },
      initialEntries[2]!,
    ]

    const afterFix = calculateFuelHistory(fixedEntries, IBEX_ID)
    expect(afterFix.summary.pendentesFaltaPainel).toBe(0)
    expect(afterFix.items[1]?.kmPorLitro).toBeCloseTo(16, 4)
    expect(afterFix.items[2]?.consolidouRegistros).toBe(false)
    expect(afterFix.items[2]?.kmPorLitro).toBeCloseTo(14, 4)
  })
})

describe('validateFuelEntry', () => {
  it('respeita tolerância de R$ 0,10 em litros * preco_litro', () => {
    const okResult = validateFuelEntry(
      {
        litros: 10,
        preco_litro: 6.0,
        valor_pago: 60.08,
        odo_km: 1750,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle, carVehicle],
      1695,
    )
    expect(okResult.isValid).toBe(true)
    expect(okResult.priceMismatch).toBe(false)

    const mismatchResult = validateFuelEntry(
      {
        litros: 10,
        preco_litro: 6.0,
        valor_pago: 60.15,
        odo_km: 1750,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle, carVehicle],
      1695,
    )
    expect(mismatchResult.priceMismatch).toBe(true)
    expect(mismatchResult.expectedValorPago).toBe(60)
  })

  it('rejeita odômetro menor que o último válido do mesmo veículo', () => {
    const result = validateFuelEntry(
      {
        litros: 12,
        preco_litro: 8.5,
        valor_pago: 102,
        odo_km: 1600,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle, carVehicle],
      1695,
    )
    expect(result.isValid).toBe(false)
    expect(result.errors.some((e) => e.includes('não pode ser menor'))).toBe(true)
  })

  it('identifica tanque incompatível e sugere veículos compatíveis na garagem', () => {
    const result = validateFuelEntry(
      {
        litros: 42,
        preco_litro: 6.0,
        valor_pago: 252,
        odo_km: 2000,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle, carVehicle],
      1695,
    )
    expect(result.tankIncompatible).toBe(true)
    expect(result.compatibleVehicles.map((v) => v.id)).toEqual([CAR_ID])
  })

  it('converte números em formato pt-BR corretamente', () => {
    expect(parsePtBrNumber('15,415')).toBe(15.415)
    expect(parsePtBrNumber('8.850')).toBe(8.85)
    expect(parsePtBrNumber('1.234,56')).toBe(1234.56)
    expect(parsePtBrNumber('  ')).toBeNull()
  })

  it('interpreta odômetro com separador de milhar brasileiro', () => {
    expect(parseOdoKmInput('4.650')).toBe(4650)
    expect(parseOdoKmInput('12.345')).toBe(12345)
    expect(parseOdoKmInput('1750')).toBe(1750)
    expect(parseOdoKmInput('1.234,6')).toBe(1235)
    expect(parseOdoKmInput('')).toBeNull()
  })
})

describe('recalculateFuelTriangle (estilo Drivvo)', () => {
  it('calcula litros automaticamente ao digitar preco_litro e valor_pago', () => {
    const res = recalculateFuelTriangle(
      'valor_pago',
      { preco_litro: 8.85, valor_pago: 100, litros: null },
      null,
    )
    expect(res.litros).toBe(11.299)
    expect(res.autoField).toBe('litros')
  })

  it('recalcula litros quando preco_litro muda e litros estava marcado como auto', () => {
    const res = recalculateFuelTriangle(
      'preco_litro',
      { preco_litro: 6.0, valor_pago: 100, litros: 11.299 },
      'litros',
    )
    expect(res.litros).toBe(16.667)
    expect(res.autoField).toBe('litros')
  })

  it('calcula valor_pago automaticamente ao digitar preco_litro e litros', () => {
    const res = recalculateFuelTriangle(
      'litros',
      { preco_litro: 8.85, valor_pago: null, litros: 15.415 },
      null,
    )
    expect(res.valor_pago).toBe(136.42)
    expect(res.autoField).toBe('valor_pago')
  })

  it('calcula preco_litro automaticamente ao digitar valor_pago e litros sem preço', () => {
    const res = recalculateFuelTriangle(
      'valor_pago',
      { preco_litro: null, valor_pago: 120, litros: 20 },
      null,
    )
    expect(res.preco_litro).toBe(6)
    expect(res.autoField).toBe('preco_litro')
  })

  it('retorna rótulo legível para tipo_combustivel', () => {
    expect(getFuelTypeLabel('gasolina_aditivada')).toBe('Gasolina Aditivada')
    expect(getFuelTypeLabel('etanol')).toBe('Etanol')
    expect(getFuelTypeLabel(null)).toBeNull()
  })
})

describe('guardrails, bounds cronológicos, prévia e atalhos', () => {
  it('calcula prevOdoKm e nextOdoKm em lançamento retroativo e exclui o próprio item na edição', () => {
    const retroBounds = findChronologicalOdoBounds(
      ibexSeedEntries,
      IBEX_ID,
      '2026-10-01T10:00:00-04:00',
    )
    expect(retroBounds.prevOdoKm).toBe(578)
    expect(retroBounds.nextOdoKm).toBe(809)
    expect(retroBounds.anchorOdoKm).toBe(578)

    const editBounds = findChronologicalOdoBounds(
      ibexSeedEntries,
      IBEX_ID,
      '2026-11-23T07:31:00-04:00',
      '8',
    )
    expect(editBounds.prevOdoKm).toBe(1441)
    expect(editBounds.nextOdoKm).toBeNull()
  })

  it('estima prévia instantânea de distância, km/L e custo/km (inclusive consolidando parcial)', () => {
    const bounds = findChronologicalOdoBounds(
      [
        ...ibexSeedEntries,
        makeEntry({
          id: '9',
          data_hora: '2026-11-28T10:00:00-04:00',
          odo_km: 1800,
          litros: 5,
          valor_pago: 44,
          tanque_cheio: false,
        }),
      ],
      IBEX_ID,
      '2026-12-01T10:00:00-04:00',
    )

    const preview = estimateFuelPreview(
      {
        litros: 15,
        preco_litro: 8.8,
        valor_pago: 132,
        odo_km: 1995,
        falta_painel: false,
        tanque_cheio: true,
      },
      bounds,
    )
    expect(preview.distanciaKm).toBe(300)
    expect(preview.consolidouRegistros).toBe(true)
    expect(preview.kmPorLitro).toBeCloseTo(15, 4)
    expect(preview.custoPorKm).toBeCloseTo(176 / 300, 4)
  })

  it('dispara odoError acima de nextOdoKm e alertas de preço, consumo irreal, futuro e duplicidade', () => {
    const result = validateFuelEntry(
      {
        litros: 10,
        preco_litro: 88.5,
        valor_pago: 136.42,
        odo_km: 950,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle, carVehicle],
      578,
      {
        nextOdoKm: 809,
        targetDateIso: '2026-11-23T07:35:00-04:00',
        now: new Date('2026-11-20T10:00:00-04:00'),
        existingEntries: ibexSeedEntries,
        lastPriceForFuel: 8.85,
        previewKmPorLitro: 62,
        previewDistanceKm: 372,
      },
    )

    expect(result.isValid).toBe(false)
    expect(result.odoError).toContain('não pode ser maior')
    expect(result.pricePerLiterWarning).not.toBeNull()
    expect(result.unrealisticConsumptionWarning).not.toBeNull()
    expect(result.futureDateWarning).not.toBeNull()
    expect(result.possibleDuplicateWarning).not.toBeNull()
  })

  it('alerta quando odômetro é igual ao anterior', () => {
    const result = validateFuelEntry(
      {
        litros: 8,
        preco_litro: 8.85,
        valor_pago: 70.8,
        odo_km: 1695,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle],
      1695,
    )
    expect(result.isValid).toBe(true)
    expect(result.odoEqualWarning).not.toBeNull()
  })

  it('extrai postos recentes únicos e último preço por combustível', () => {
    const withStations: FuelEntryRecord[] = [
      ...ibexSeedEntries,
      makeEntry({
        id: '9',
        data_hora: '2026-11-30T10:00:00-04:00',
        posto_nome: 'posto shell centro',
        tipo_combustivel: 'gasolina_comum',
        preco_litro: 6.19,
      }),
      makeEntry({
        id: '10',
        data_hora: '2026-12-01T10:00:00-04:00',
        posto_nome: 'Posto Shell Centro',
        tipo_combustivel: 'gasolina_aditivada',
        preco_litro: 6.49,
      }),
    ]
    const stations = extractRecentStations(withStations, IBEX_ID)
    expect(stations).toEqual(['Posto Shell Centro', 'Posto Teste'])
    expect(findLastPriceForFuel(withStations, IBEX_ID, 'gasolina_aditivada')).toBe(6.49)
    expect(findLastPriceForFuel(withStations, IBEX_ID, 'gasolina_comum')).toBe(6.19)
    expect(findLastPriceForFuel(withStations, IBEX_ID, 'etanol')).toBe(6.49)
  })

  it('bloqueia etanol na IBEX 700 e sugere veículo flex compatível', () => {
    const ibexGasOnly: VehicleCapacityInfo = {
      ...ibexVehicle,
      combustiveis_aceitos: ['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium'],
    }
    const carFlex: VehicleCapacityInfo = {
      ...carVehicle,
      combustiveis_aceitos: ['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium', 'etanol'],
    }

    const res = validateFuelEntry(
      {
        litros: 12,
        preco_litro: 4.19,
        valor_pago: 50.28,
        odo_km: 1900,
        falta_painel: false,
        tanque_cheio: true,
        tipo_combustivel: 'etanol',
      },
      ibexGasOnly,
      [ibexGasOnly, carFlex],
      1695,
    )

    expect(res.isValid).toBe(false)
    expect(res.fuelIncompatible).toBe(true)
    expect(res.fuelCompatibleVehicles.map((v) => v.id)).toEqual([CAR_ID])
  })

  it('calcula prévia do trecho seguinte em lançamento tardio e valida salto acima da autonomia', () => {
    const bounds = findChronologicalOdoBounds(
      ibexSeedEntries,
      IBEX_ID,
      '2026-10-05T10:00:00-04:00', // Entre #3 (578 km) e #4 (809 km, 16.45 L)
    )
    expect(bounds.prevOdoKm).toBe(578)
    expect(bounds.nextOdoKm).toBe(809)

    const preview = estimateFuelPreview(
      {
        litros: 8,
        preco_litro: 8.79,
        valor_pago: 70.32,
        odo_km: 700,
        falta_painel: false,
        tanque_cheio: true,
      },
      bounds,
    )
    expect(preview.distanciaKm).toBe(122)
    expect(preview.nextSegmentDistanceKm).toBe(109)
    expect(preview.nextSegmentKmPorLitro).toBeCloseTo(109 / 16.45, 4)

    // Odômetro menor que prevOdoKm ativa isLateEntryOdoHint
    const lateErr = validateFuelEntry(
      {
        litros: 10,
        preco_litro: 8.8,
        valor_pago: 88,
        odo_km: 1500,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle],
      1695,
    )
    expect(lateErr.isValid).toBe(false)
    expect(lateErr.isLateEntryOdoHint).toBe(true)

    // Salto > 900 km (20L * 45 km/L) dispara aviso baseado no tanque do veículo
    const jumpWarn = validateFuelEntry(
      {
        litros: 18,
        preco_litro: 8.8,
        valor_pago: 158.4,
        odo_km: 2700,
        falta_painel: false,
        tanque_cheio: true,
      },
      ibexVehicle,
      [ibexVehicle],
      1695,
      {
        previewDistanceKm: 1005,
        previewKmPorLitro: 55.8,
      },
    )
    expect(jumpWarn.maxReasonableDistanceKm).toBe(900)
    expect(jumpWarn.unrealisticConsumptionWarning).toContain('900 km')
  })

  it('sinaliza odoInconsistente quando data posterior possui odômetro menor', () => {
    const outOfOrder: FuelEntryRecord[] = [
      makeEntry({ id: 'o0', data_hora: '2026-10-01T10:00:00-04:00', odo_km: 0, litros: null, valor_pago: 0 }),
      makeEntry({ id: 'o1', data_hora: '2026-10-10T10:00:00-04:00', odo_km: 500, litros: 15, valor_pago: 120 }),
      makeEntry({ id: 'o2', data_hora: '2026-10-12T10:00:00-04:00', odo_km: 300, litros: 10, valor_pago: 80 }),
    ]
    const result = calculateFuelHistory(outOfOrder, IBEX_ID)
    expect(result.items[2]?.odoInconsistente).toBe(true)
    expect(result.items[2]?.kmPorLitro).toBeNull()
  })

  it('findLastFuelType retorna o combustível válido mais recente do veículo', () => {
    const entries: FuelEntryRecord[] = [
      makeEntry({ id: 'f1', data_hora: '2026-10-01T10:00:00-04:00', odo_km: 100, tipo_combustivel: 'gasolina_comum' }),
      makeEntry({ id: 'f2', data_hora: '2026-10-10T10:00:00-04:00', odo_km: 300, tipo_combustivel: 'gasolina_premium' }),
      makeEntry({ id: 'f3', data_hora: '2026-10-20T10:00:00-04:00', odo_km: 500, tipo_combustivel: null }),
      makeEntry({ id: 'f4', veiculo_id: CAR_ID, data_hora: '2026-10-25T10:00:00-04:00', odo_km: 1000, tipo_combustivel: 'etanol' }),
    ]
    expect(findLastFuelType(entries, IBEX_ID)).toBe('gasolina_premium')
    expect(findLastFuelType(entries, CAR_ID)).toBe('etanol')
    expect(findLastFuelType([], IBEX_ID)).toBeNull()
  })
})

describe('suggestTankFillStatus', () => {
  it('sugere parcial com alta confiança quando distância/média indica muito mais litros e valor é redondo', () => {
    const res = suggestTankFillStatus({
      litros: 5.8,
      valorPago: 50,
      capacidadeTanqueLitros: 20,
      distanciaKm: 250,
      mediaHistoricaKmPorL: 18,
      panelGaugeLevel: null,
      panelCapturedAfterPump: null,
    })
    expect(res).not.toBeNull()
    expect(res?.suggestedTanqueCheio).toBe(false)
    expect(res?.confidence).toBe('alta')
    expect(res?.expectedLiters).toBeCloseTo(13.89, 2)
  })

  it('não gera falso alerta em trecho curto com tanque cheio', () => {
    const res = suggestTankFillStatus({
      litros: 4.5,
      valorPago: 40,
      capacidadeTanqueLitros: 20,
      distanciaKm: 80,
      mediaHistoricaKmPorL: 18,
      panelGaugeLevel: null,
      panelCapturedAfterPump: null,
    })
    expect(res).toBeNull()
  })

  it('sugere parcial quando painel fotografado depois da bomba mostra tanque incompleto', () => {
    const res = suggestTankFillStatus({
      litros: 10,
      valorPago: 87.3,
      capacidadeTanqueLitros: 20,
      distanciaKm: null,
      mediaHistoricaKmPorL: null,
      panelGaugeLevel: 'incompleto',
      panelCapturedAfterPump: true,
    })
    expect(res?.suggestedTanqueCheio).toBe(false)
    expect(res?.confidence).toBe('alta')
  })

  it('ignora marcador incompleto se a foto do painel foi tirada antes da bomba', () => {
    const res = suggestTankFillStatus({
      litros: 15,
      valorPago: 132.4,
      capacidadeTanqueLitros: 20,
      distanciaKm: 260,
      mediaHistoricaKmPorL: 18,
      panelGaugeLevel: 'incompleto',
      panelCapturedAfterPump: false,
    })
    expect(res).toBeNull()
  })

  it('sugere tanque cheio quando painel pós-bomba está 100% cheio', () => {
    const res = suggestTankFillStatus({
      litros: 14,
      valorPago: 120,
      capacidadeTanqueLitros: 20,
      distanciaKm: 250,
      mediaHistoricaKmPorL: 18,
      panelGaugeLevel: 'cheio',
      panelCapturedAfterPump: true,
    })
    expect(res?.suggestedTanqueCheio).toBe(true)
    expect(res?.confidence).toBe('media')
  })

  it('soma pendingLiters ao avaliar se o ciclo atual completou o tanque', () => {
    const res = suggestTankFillStatus({
      litros: 5,
      valorPago: 40,
      capacidadeTanqueLitros: 20,
      distanciaKm: 250,
      mediaHistoricaKmPorL: 18,
      pendingLiters: 9,
      panelGaugeLevel: null,
      panelCapturedAfterPump: null,
    })
    expect(res).toBeNull()
  })
})

