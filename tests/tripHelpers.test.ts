import { describe, expect, it } from 'vitest'
import type { FuelEntryRecord } from '../app/utils/fuelCalculations'
import {
  analyzeRoadbookAutonomy,
  buildGoogleMapsDayRouteUrl,
  buildGoogleMapsRouteUrl,
  buildNextStopNavigation,
  buildPrimaryGoogleMapsRoute,
  buildStopNavigationLinks,
  buildTripShareText,
  buildWazeTripNavigation,
  calculateTripMetrics,
  getChecklistCategoryLabel,
  getDefaultChecklistPreset,
  getExpenseCategoryLabel,
  getStopTypeLabel,
  getTripStatusLabel,
  groupStopsByDay,
  type TripChecklistRecord,
  type TripExpenseRecord,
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

function makeStop(overrides: Partial<TripStopRecord>): TripStopRecord {
  return {
    id: overrides.id ?? 's1',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    ordem: overrides.ordem ?? 1,
    dia_numero: overrides.dia_numero ?? 1,
    titulo: overrides.titulo ?? 'Parada',
    tipo: overrides.tipo ?? 'parada',
    km_previsto: overrides.km_previsto !== undefined ? overrides.km_previsto : null,
    local_busca: overrides.local_busca ?? null,
    checkin_em: overrides.checkin_em ?? null,
    checkin_odo_km: overrides.checkin_odo_km ?? null,
    latitude: overrides.latitude ?? null,
    longitude: overrides.longitude ?? null,
    observacoes: null,
    created_at: '2026-12-10T07:00:00Z',
    updated_at: '2026-12-10T07:00:00Z',
  }
}

describe('tripHelpers labels e presets', () => {
  it('retorna labels em português para status, parada, categoria e despesa', () => {
    expect(getTripStatusLabel('planejada')).toBe('Planejada')
    expect(getTripStatusLabel('em_andamento')).toBe('Em andamento')
    expect(getTripStatusLabel('concluida')).toBe('Concluída')
    expect(getStopTypeLabel('abastecimento')).toBe('Abastecimento')
    expect(getChecklistCategoryLabel('moto_veiculo')).toBe('Veículo')
    expect(getExpenseCategoryLabel('pedagio')).toBe('Pedágio')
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

describe('groupStopsByDay, Google Maps e Autonomia', () => {
  const stops: TripStopRecord[] = [
    makeStop({ id: 's3', dia_numero: 2, ordem: 1, titulo: 'Rota da Serpente', km_previsto: 760 }),
    makeStop({ id: 's1', dia_numero: 1, ordem: 1, titulo: 'Campo Grande', tipo: 'saida', km_previsto: 0 }),
    makeStop({ id: 's2', dia_numero: 1, ordem: 2, titulo: 'Maringá', tipo: 'hospedagem', km_previsto: 610 }),
    makeStop({ id: 's4', dia_numero: 2, ordem: 2, titulo: 'Curitiba', tipo: 'chegada', km_previsto: 1120 }),
  ]

  it('agrupa e ordena paradas por dia e ordem', () => {
    const grouped = groupStopsByDay(stops)
    expect(grouped).toHaveLength(2)
    expect(grouped[0]!.dayNumber).toBe(1)
    expect(grouped[0]!.stops.map((s) => s.titulo)).toEqual(['Campo Grande', 'Maringá'])
    expect(grouped[1]!.dayNumber).toBe(2)
    expect(grouped[1]!.stops.map((s) => s.titulo)).toEqual(['Rota da Serpente', 'Curitiba'])
  })

  it('gera URL de rota do Google Maps com waypoints intermediários e links Waze/Maps por parada', () => {
    const routeUrl = buildGoogleMapsRouteUrl(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      [
        ...stops,
        makeStop({ id: 's5', dia_numero: 2, ordem: 3, titulo: 'Maringá' }),
      ],
    )
    expect(routeUrl).toContain('origin=Campo+Grande')
    expect(routeUrl).toContain('destination=Curitiba')
    expect(routeUrl).toContain('waypoints=Maring%C3%A1%7CRota+da+Serpente')

    expect(buildGoogleMapsDayRouteUrl([])).toBeNull()
    expect(buildGoogleMapsDayRouteUrl([makeStop({ id: 's-one', titulo: 'Maringá' })])).toBeNull()

    const dayUrl = buildGoogleMapsDayRouteUrl([
      makeStop({ id: 'd1', dia_numero: 3, ordem: 1, titulo: 'Saída Maringá', local_busca: 'Maringá, PR' }),
      makeStop({ id: 'd2', dia_numero: 3, ordem: 2, titulo: 'MAPY', local_busca: 'Mauá da Serra, PR' }),
      makeStop({ id: 'd3', dia_numero: 3, ordem: 3, titulo: 'Rota 218', local_busca: 'Carlópolis, PR' }),
      makeStop({ id: 'd4', dia_numero: 3, ordem: 4, titulo: 'Ponta Grossa', local_busca: 'Ponta Grossa, PR' }),
    ])
    expect(dayUrl).toContain('origin=Maring')
    expect(dayUrl).toContain('destination=Ponta+Grossa')
    expect(dayUrl).toContain('waypoints=Mau')
    expect(dayUrl).toContain('Carl')

    const nav = buildStopNavigationLinks(
      makeStop({ titulo: 'Rota Biker 1', latitude: -24.1234, longitude: -49.5678 }),
    )
    expect(nav.googleMapsUrl).toContain('google.com/maps/dir/?api=1')
    expect(nav.googleMapsUrl).toContain('destination=-24.1234%2C-49.5678')
    expect(nav.googleMapsUrl).toContain('dir_action=navigate')
    expect(nav.wazeUrl).toContain('waze.com/ul')

    const nextTextNav = buildNextStopNavigation(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      stops,
    )
    expect(nextTextNav!.targetLabel).toBe('Maringá')
    expect(nextTextNav!.activeDayNumber).toBe(1)
    expect(nextTextNav!.googleMapsUrl).toContain('google.com/maps/dir/?api=1')
    expect(nextTextNav!.googleMapsUrl).toContain('dir_action=navigate')
    expect(nextTextNav!.wazeUrl).toContain('waze.com/ul')

    const multiDayPrimary = buildPrimaryGoogleMapsRoute(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      stops,
    )
    expect(multiDayPrimary!.isDayRoute).toBe(true)
    expect(multiDayPrimary!.dayNumber).toBe(1)
    expect(multiDayPrimary!.label).toBe('Rota completa · Dia 1 (Maps)')

    const singleDayPrimary = buildPrimaryGoogleMapsRoute(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      [
        makeStop({ id: 'u1', dia_numero: 1, ordem: 1, titulo: 'Campo Grande', tipo: 'saida' }),
        makeStop({ id: 'u2', dia_numero: 1, ordem: 2, titulo: 'Maringá', tipo: 'parada' }),
        makeStop({ id: 'u3', dia_numero: 1, ordem: 3, titulo: 'Curitiba', tipo: 'chegada' }),
      ],
    )
    expect(singleDayPrimary!.isDayRoute).toBe(false)
    expect(singleDayPrimary!.label).toBe('Rota completa no Google Maps')
  })

  it('gera link do Waze apontando para a próxima parada pendente e avança até o destino final', () => {
    const step1 = buildWazeTripNavigation({ origem: 'Campo Grande', destino: 'Curitiba' }, stops)
    expect(step1).not.toBeNull()
    expect(step1!.targetLabel).toBe('Maringá')
    expect(step1!.isIntermediateStop).toBe(true)
    expect(step1!.url).toContain('waze.com/ul')
    expect(step1!.url).toContain('Maring')

    const afterMaringa = stops.map((s) =>
      s.id === 's2' ? { ...s, checkin_em: '2026-12-10T18:00:00Z' } : s,
    )
    const step2 = buildWazeTripNavigation(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      afterMaringa,
    )
    expect(step2!.targetLabel).toBe('Rota da Serpente')
    expect(step2!.isIntermediateStop).toBe(true)

    const onlyFinalPending = afterMaringa.map((s) =>
      s.id === 's3' ? { ...s, checkin_em: '2026-12-11T11:00:00Z' } : s,
    )
    const step3 = buildWazeTripNavigation(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      onlyFinalPending,
    )
    expect(step3!.targetLabel).toBe('Curitiba')
    expect(step3!.isIntermediateStop).toBe(false)
  })

  it('usa fallback para destino e coordenadas no Waze quando aplicável', () => {
    const noStops = buildWazeTripNavigation({ origem: 'Campo Grande', destino: 'Curitiba' }, [])
    expect(noStops).toEqual({
      url: 'https://waze.com/ul?q=Curitiba&navigate=yes',
      targetLabel: 'Curitiba',
      isIntermediateStop: false,
    })

    expect(buildWazeTripNavigation({ origem: null, destino: null }, [])).toBeNull()

    const coordsStop = buildWazeTripNavigation(
      { origem: 'Campo Grande', destino: 'Curitiba' },
      [makeStop({ id: 's9', titulo: 'Mirante', latitude: -24.1234, longitude: -49.5678 })],
    )
    expect(coordsStop!.url).toContain('ll=-24.1234%2C-49.5678')
    expect(coordsStop!.isIntermediateStop).toBe(true)
  })

  it('alerta trechos acima da autonomia segura sem parada de abastecimento', () => {
    const alerts = analyzeRoadbookAutonomy(stops, 260)
    expect(alerts.length).toBeGreaterThanOrEqual(1)
    expect(alerts[0]!.stopTitle).toBe('Maringá')
    expect(alerts[0]!.gapKm).toBe(610)
  })
})

describe('calculateTripMetrics e buildTripShareText', () => {
  it('consolida distância, combustível, gastos extras, consumo médio e resumo compartilhável', () => {
    const entries: FuelEntryRecord[] = [
      makeFuel({ id: 'f1', odo_km: 2150, litros: 10, valor_pago: 60 }),
      makeFuel({ id: 'f2', odo_km: 2400, litros: 15, valor_pago: 90 }),
    ]

    const stops: TripStopRecord[] = [
      makeStop({ id: 's1', ordem: 1, titulo: 'Saída', tipo: 'saida', checkin_em: '2026-12-10T07:00:00Z', checkin_odo_km: 2000 }),
      makeStop({ id: 's2', ordem: 2, titulo: 'Chegada', tipo: 'chegada', checkin_em: null }),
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

    const expenses: TripExpenseRecord[] = [
      {
        id: 'e1',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        parada_id: null,
        categoria: 'pedagio',
        descricao: 'Pedágio PR',
        valor: 25,
        data_hora: '2026-12-10T11:00:00Z',
        observacoes: null,
        created_at: '2026-12-10T11:00:00Z',
        updated_at: '2026-12-10T11:00:00Z',
      },
      {
        id: 'e2',
        user_id: 'u1',
        veiculo_id: 'v1',
        viagem_id: 't1',
        parada_id: null,
        categoria: 'hospedagem',
        descricao: 'Hotel Maringá',
        valor: 225,
        data_hora: '2026-12-10T20:00:00Z',
        observacoes: null,
        created_at: '2026-12-10T20:00:00Z',
        updated_at: '2026-12-10T20:00:00Z',
      },
    ]

    const metrics = calculateTripMetrics(
      { odo_inicio: 1900, odo_fim: 2400, km_estimado: 500 },
      entries,
      stops,
      checklist,
      expenses,
    )

    expect(metrics.distanciaKm).toBe(500)
    expect(metrics.totalLitros).toBe(25)
    expect(metrics.totalGasto).toBe(150)
    expect(metrics.totalGastosExtras).toBe(250)
    expect(metrics.totalGastoGeral).toBe(400)
    expect(metrics.custoGeralPorKm).toBe(0.8)
    expect(metrics.gastosPorCategoria.pedagio).toBe(25)
    expect(metrics.gastosPorCategoria.hospedagem).toBe(225)
    expect(metrics.mediaKmPorL).toBe(20)
    expect(metrics.paradasConcluidas).toBe(1)
    expect(metrics.checklistPercent).toBe(50)

    const share = buildTripShareText(
      { titulo: 'Curitiba', origem: 'Campo Grande', destino: 'Curitiba', km_estimado: 1120 },
      'IBEX 700',
      metrics,
      stops,
    )
    expect(share).toContain('Curitiba')
    expect(share).toContain('IBEX 700')
    expect(share).toContain('R$ 400,00')
  })
})
