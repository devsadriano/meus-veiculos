import { describe, expect, it } from 'vitest'
import type { FuelEntryRecord } from '../app/utils/fuelCalculations'
import { buildRemainingDayRouteInfo, type TripRecord, type TripStopRecord } from '../app/utils/tripHelpers'
import {
  buildFamilyStatusWhatsAppMessage,
  buildFamilyStatusWhatsAppUrl,
  buildZonedDateMs,
  calculateSunsetEpochMs,
  computeRidingModeSnapshot,
  computeTripDynamicAutonomy,
  computeTripDynamicTimeline,
  evaluateRefuelAgainstRoadbook,
  findNearestPendingFuelStop,
  formatTimeInTimezone,
  inferBrazilTimezoneIana,
  isProtectedStopBinding,
  resolveStopBinding,
} from '../app/utils/tripDynamics'

const baseTrip: TripRecord = {
  id: 't1',
  user_id: 'u1',
  veiculo_id: 'v1',
  titulo: 'Campo Grande → Curitiba',
  origem: 'Campo Grande (MS)',
  destino: 'Curitiba (PR)',
  status: 'em_andamento',
  data_prevista_inicio: '2027-01-15',
  data_prevista_fim: '2027-01-18',
  data_inicio: '2027-01-15T10:00:00Z',
  data_fim: null,
  odo_inicio: 2100,
  odo_fim: null,
  km_estimado: 1570,
  observacoes: null,
  historia_gerada: null,
  velocidade_media_kmh: 85,
  hora_saida_padrao: '06:00',
  evitar_noite: true,
  modo_chuva: false,
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
}

function makeStop(overrides: Partial<TripStopRecord>): TripStopRecord {
  return {
    id: overrides.id ?? 's1',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    ordem: overrides.ordem ?? 1,
    dia_numero: overrides.dia_numero ?? 1,
    data_prevista: overrides.data_prevista ?? '2027-01-15',
    horario_previsto: overrides.horario_previsto ?? null,
    titulo: overrides.titulo ?? 'Parada',
    tipo: overrides.tipo ?? 'parada',
    km_previsto: overrides.km_previsto ?? 0,
    local_busca: overrides.local_busca ?? null,
    checkin_em: overrides.checkin_em ?? null,
    checkin_odo_km: overrides.checkin_odo_km ?? null,
    latitude: overrides.latitude ?? null,
    longitude: overrides.longitude ?? null,
    observacoes: overrides.observacoes ?? null,
    relato: overrides.relato ?? null,
    tipo_vinculo: overrides.tipo_vinculo ?? null,
    status_parada: overrides.status_parada ?? 'pendente',
    improvisada: overrides.improvisada ?? false,
    tempo_parada_min: overrides.tempo_parada_min ?? null,
    janela_abre: overrides.janela_abre ?? null,
    janela_fecha: overrides.janela_fecha ?? null,
    compromisso_ate: overrides.compromisso_ate ?? null,
    perfil_terreno: overrides.perfil_terreno ?? null,
    fuso_iana: overrides.fuso_iana ?? null,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  }
}

function makeFuel(overrides: Partial<FuelEntryRecord>): FuelEntryRecord {
  return {
    id: overrides.id ?? 'f1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    parada_id: overrides.parada_id ?? null,
    data_hora: overrides.data_hora ?? '2027-01-15T12:00:00Z',
    odo_km: overrides.odo_km !== undefined ? overrides.odo_km : 2300,
    litros: overrides.litros !== undefined ? overrides.litros : 12,
    preco_litro: 6,
    valor_pago: 72,
    tanque_cheio: overrides.tanque_cheio ?? true,
    tipo_combustivel: 'gasolina_comum',
    falta_painel: overrides.falta_painel ?? false,
    posto_nome: overrides.posto_nome ?? 'Posto',
    observacoes: overrides.observacoes ?? null,
    foto_bomba_url: null,
    foto_painel_url: null,
    sync_status: 'synced',
    created_at: '2027-01-15T12:00:00Z',
  }
}

describe('tripDynamics', () => {
  it('detecta fuso horário MS vs SP/PR e recalcula ETA com atraso de 45 min e permanência ao vivo', () => {
    expect(inferBrazilTimezoneIana('Campo Grande - MS', -54.63)).toBe('America/Campo_Grande')
    expect(inferBrazilTimezoneIana('Presidente Epitácio - SP', -52.15)).toBe('America/Sao_Paulo')
    expect(inferBrazilTimezoneIana('Maringá - PR', -51.93)).toBe('America/Sao_Paulo')

    const saidaAtrasadaMs = buildZonedDateMs('2027-01-15', '06:45', 'America/Campo_Grande')!
    const stops = [
      makeStop({
        id: 's1',
        ordem: 1,
        titulo: 'Saída Campo Grande',
        tipo: 'saida',
        horario_previsto: '06:00',
        local_busca: 'Campo Grande - MS',
        latitude: -20.41735,
        longitude: -54.638389,
        km_previsto: 0,
        checkin_em: new Date(saidaAtrasadaMs).toISOString(),
      }),
      makeStop({
        id: 's2',
        ordem: 2,
        titulo: 'Auto Posto R.A Ipiranga',
        tipo: 'abastecimento',
        local_busca: 'Santa Rita do Pardo - MS',
        latitude: -21.305664,
        longitude: -52.823934,
        km_previsto: 243,
        tempo_parada_min: 15,
      }),
      makeStop({
        id: 's3',
        ordem: 3,
        titulo: 'Posto da Ponte',
        tipo: 'abastecimento',
        local_busca: 'Presidente Epitácio - SP',
        latitude: -21.780334,
        longitude: -52.152482,
        km_previsto: 341,
        tempo_parada_min: 50,
      }),
      makeStop({
        id: 's4',
        ordem: 4,
        titulo: 'Maringá',
        tipo: 'hospedagem',
        local_busca: 'Maringá - PR',
        latitude: -23.421,
        longitude: -51.933056,
        km_previsto: 601,
      }),
    ]

    const result = computeTripDynamicTimeline({
      trip: baseTrip,
      stops,
      nowMs: saidaAtrasadaMs,
    })

    expect(result.byStopId.s2?.delayMinutes).toBe(45)
    expect(result.byStopId.s3?.timezoneIana).toBe('America/Sao_Paulo')
    expect(result.byStopId.s3?.timezoneDiffMinutesFromPrev).toBe(60)
    expect(result.byStopId.s4?.delayMinutes).toBe(45)
    expect(result.byStopId.s4?.binding).toBe('pernoite')
    expect(isProtectedStopBinding(result.byStopId.s4!.binding)).toBe(true)
    expect(isProtectedStopBinding(resolveStopBinding(stops[1]!))).toBe(false)

    // Se o usuário já está parado há 1h depois do check-in, o ETA desliza com max(now, checkin + stay)
    const almocoCheckinMs = buildZonedDateMs('2027-01-15', '12:00', 'America/Sao_Paulo')!
    const nowAfterLunchMs = buildZonedDateMs('2027-01-15', '13:30', 'America/Sao_Paulo')!
    const stopsWithLunch = stops.map((s) =>
      s.id === 's3' ? { ...s, checkin_em: new Date(almocoCheckinMs).toISOString() } : s,
    )
    const afterLunch = computeTripDynamicTimeline({
      trip: baseTrip,
      stops: stopsWithLunch,
      nowMs: nowAfterLunchMs,
    })
    // 260 km / 85 km/h = ~184 min (3h04) a partir de 13:30 = 16:34 BRT
    expect(afterLunch.byStopId.s4?.estimatedLocalTime).toBe('16:34')
  })

  it('calcula pôr do sol astronômico offline em janeiro (Campo Grande e Maringá)', () => {
    const cgSunsetMs = calculateSunsetEpochMs('2027-01-15', -20.41735, -54.638389)
    const mgaSunsetMs = calculateSunsetEpochMs('2027-01-15', -23.421, -51.933056)
    expect(cgSunsetMs).not.toBeNull()
    expect(mgaSunsetMs).not.toBeNull()

    const cgTime = formatTimeInTimezone(cgSunsetMs, 'America/Campo_Grande')!
    const mgaTime = formatTimeInTimezone(mgaSunsetMs, 'America/Sao_Paulo')!
    expect(cgTime.startsWith('18:')).toBe(true)
    expect(mgaTime.startsWith('19:')).toBe(true)
  })

  it('aplica perfil de serra + Modo Chuva (-20%) e alerta fechamento, compromisso e pôr do sol', () => {
    const stops = [
      makeStop({
        id: 'd4-1',
        dia_numero: 4,
        ordem: 1,
        data_prevista: '2027-01-18',
        titulo: 'Saída Ponta Grossa',
        tipo: 'saida',
        horario_previsto: '07:30',
        local_busca: 'Ponta Grossa - PR',
        km_previsto: 0,
      }),
      makeStop({
        id: 'd4-2',
        dia_numero: 4,
        ordem: 2,
        data_prevista: '2027-01-18',
        titulo: 'Serpenteando Café',
        tipo: 'ponto_turistico',
        local_busca: 'Bocaiúva do Sul - PR',
        km_previsto: 160,
        perfil_terreno: 'serra',
        tempo_parada_min: 30,
        janela_fecha: '11:30',
      }),
      makeStop({
        id: 'd4-3',
        dia_numero: 4,
        ordem: 3,
        data_prevista: '2027-01-18',
        titulo: 'CFMOTO Brava Motors',
        tipo: 'chegada',
        local_busca: 'Curitiba - PR',
        latitude: -25.4525,
        longitude: -49.2789,
        km_previsto: 220,
        compromisso_ate: '12:30',
      }),
    ]

    const rainTimeline = computeTripDynamicTimeline({
      trip: { ...baseTrip, modo_chuva: true },
      stops,
      nowMs: buildZonedDateMs('2027-01-18', '07:30', 'America/Sao_Paulo')!,
    })

    // Serra (45 km/h) com chuva (-20%) = 36 km/h
    expect(rainTimeline.byStopId['d4-2']?.effectiveSpeedKmh).toBe(36)
    expect(rainTimeline.byStopId['d4-2']?.missesClosingWindow).toBe(true)
    expect(rainTimeline.byStopId['d4-3']?.missesHardDeadline).toBe(true)

    // Simular pular parada opcional recupera os 30 min de permanência
    const skippedTimeline = computeTripDynamicTimeline({
      trip: { ...baseTrip, modo_chuva: true },
      stops,
      skippedStopIdsOverride: ['d4-2'],
    })
    expect(skippedTimeline.byStopId['d4-2']?.status).toBe('pulada')
    expect(
      skippedTimeline.byStopId['d4-3']!.estimatedArrivalMs! <
        rainTimeline.byStopId['d4-3']!.estimatedArrivalMs!,
    ).toBe(true)
  })

  it('recalcula autonomia com posto trocado (tanque cheio, parcial e GPS Haversine sem painel)', () => {
    const stops = [
      makeStop({ id: 's1', ordem: 1, tipo: 'saida', km_previsto: 0, checkin_em: '2027-01-15T10:00:00Z', checkin_odo_km: 2100 }),
      makeStop({ id: 's2', ordem: 2, titulo: 'Posto 1', tipo: 'abastecimento', km_previsto: 150, latitude: -21.305664, longitude: -52.823934 }),
      makeStop({ id: 's3', ordem: 3, titulo: 'Posto 2', tipo: 'abastecimento', km_previsto: 280, latitude: -21.780334, longitude: -52.152482 }),
      makeStop({ id: 's4', ordem: 4, titulo: 'Maringá', tipo: 'hospedagem', km_previsto: 400 }),
    ]

    // Tanque cheio no km 200 (odo 2300) com autonomia segura de 250 km -> alcança 450 km, logo Posto 2 (280) vira folga
    const fullRefuel = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops,
      linkedEntries: [makeFuel({ odo_km: 2300, tanque_cheio: true, litros: 12 })],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
    })
    expect(fullRefuel.currentRoadbookKm).toBe(200)
    expect(fullRefuel.maxReachableRoadbookKm).toBe(450)
    expect(fullRefuel.fuelStopUrgencyById.s3).toBe('folga')
    expect(fullRefuel.alerts).toHaveLength(0)

    // Tanque parcial de 6 L no km 200 (média 15 km/L = +90 km, soma sobre 50 km que restavam = 140 km)
    const partialRefuel = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops,
      linkedEntries: [makeFuel({ odo_km: 2300, tanque_cheio: false, litros: 6 })],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
    })
    expect(partialRefuel.maxReachableRoadbookKm).toBe(340)
    expect(partialRefuel.fuelStopUrgencyById.s3).toBe('critico')

    // Fallback GPS offline quando o abastecimento não tem odômetro (falta_painel = true)
    const gpsFallback = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops,
      linkedEntries: [makeFuel({ odo_km: null, falta_painel: true, tanque_cheio: true })],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
      currentCoords: { latitude: -21.7804, longitude: -52.1525 },
    })
    expect(gpsFallback.calibratedBy).toBe('gps')
    expect(gpsFallback.currentRoadbookKm).toBe(280)

    // Match automático de posto próximo (< 1,5 km)
    const nearMatch = findNearestPendingFuelStop(stops, {
      latitude: -21.306,
      longitude: -52.824,
    })
    expect(nearMatch?.stop.id).toBe('s2')
    expect(nearMatch!.distanceKm).toBeLessThan(1.5)

    const farMatch = findNearestPendingFuelStop(stops, {
      latitude: -20.41735,
      longitude: -54.638389,
    })
    expect(farMatch).toBeNull()
  })

  it('avalia abastecimento no roadbook (already_linked, auto_checkin, suggest_substitute urbano e improvised_only)', () => {
    const cityTrip: TripRecord = { ...baseTrip, odo_inicio: 2100 }
    const cityStops = [
      makeStop({
        id: 'c0',
        dia_numero: 1,
        ordem: 1,
        titulo: 'Casa Vila Nasser',
        tipo: 'saida',
        km_previsto: 0,
        checkin_em: '2027-01-10T12:00:00Z',
        checkin_odo_km: 2100,
        latitude: -20.41735,
        longitude: -54.638389,
      }),
      makeStop({
        id: 'c1',
        dia_numero: 1,
        ordem: 2,
        titulo: 'Auto Posto Tamandaré',
        tipo: 'abastecimento',
        km_previsto: 2,
        latitude: -20.422,
        longitude: -54.655,
      }),
      makeStop({
        id: 'c2',
        dia_numero: 1,
        ordem: 3,
        titulo: 'Posto Castelo Locatelli',
        tipo: 'abastecimento',
        km_previsto: 4.5,
        latitude: -20.44,
        longitude: -54.62,
      }),
    ]

    // Caso 0: paradaId já vinculado
    const linked = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: cityStops,
      fuelEvent: {
        fuelEntryId: 'fe-0',
        odoKm: 2102,
        litros: 5,
        tanqueCheio: true,
        postoNome: 'Tamandaré',
        dataHora: '2027-01-10T12:10:00Z',
        coords: null,
        paradaId: 'c1',
      },
    })
    expect(linked.kind).toBe('already_linked')
    if (linked.kind === 'already_linked') {
      expect(linked.matchedStop.id).toBe('c1')
    }

    // Caso 1a: auto check-in via GPS (< 1,5 km)
    const gpsAuto = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: cityStops,
      fuelEvent: {
        fuelEntryId: 'fe-1',
        odoKm: 2102,
        litros: 5,
        tanqueCheio: true,
        postoNome: null,
        dataHora: '2027-01-10T12:10:00Z',
        coords: { latitude: -20.4222, longitude: -54.6552 },
      },
    })
    expect(gpsAuto.kind).toBe('auto_checkin')
    if (gpsAuto.kind === 'auto_checkin') {
      expect(gpsAuto.matchReason).toBe('gps')
      expect(gpsAuto.matchedStop.id).toBe('c1')
    }

    // Caso 1b: auto check-in por odômetro sem GPS (<= 1,5 km)
    const odoAuto = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: cityStops,
      fuelEvent: {
        fuelEntryId: 'fe-2',
        odoKm: 2102,
        litros: 4,
        tanqueCheio: true,
        postoNome: 'Outro Nome',
        dataHora: '2027-01-10T12:10:00Z',
        coords: null,
      },
    })
    expect(odoAuto.kind).toBe('auto_checkin')
    if (odoAuto.kind === 'auto_checkin') {
      expect(odoAuto.matchReason).toBe('odometro')
      expect(odoAuto.matchedStop.id).toBe('c1')
    }

    // Caso 2: no cenário urbano (postos a 2,5 km), pular c1 e abastecer no km 3,8 sem GPS NÃO dá falso auto_checkin em c1
    const subUrban = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: cityStops,
      fuelEvent: {
        fuelEntryId: 'fe-3',
        odoKm: 2104,
        litros: 5,
        tanqueCheio: true,
        postoNome: 'Posto Av. Mascarenhas',
        dataHora: '2027-01-10T12:15:00Z',
        coords: null,
      },
    })
    expect(subUrban.kind).toBe('auto_checkin')
    if (subUrban.kind === 'auto_checkin') {
      // 2104 está a 0.5 km de c2 (4.5), jamais casa com c1 (2.0)
      expect(subUrban.matchedStop.id).toBe('c2')
    }

    // Posto fora do planejado em viagem rodoviária -> suggest_substitute
    const highwayStops = [
      makeStop({ id: 'h0', dia_numero: 1, ordem: 1, tipo: 'saida', km_previsto: 0, checkin_em: '2027-01-15T10:00:00Z', checkin_odo_km: 2100 }),
      makeStop({ id: 'h1', dia_numero: 1, ordem: 2, titulo: 'Posto R.A Ipiranga', tipo: 'abastecimento', km_previsto: 243 }),
      makeStop({ id: 'h2', dia_numero: 1, ordem: 3, titulo: 'Posto da Ponte', tipo: 'abastecimento', km_previsto: 341 }),
      makeStop({ id: 'h3', dia_numero: 1, ordem: 4, titulo: 'Maringá', tipo: 'hospedagem', km_previsto: 601 }),
    ]
    const subHighway = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: highwayStops,
      fuelEvent: {
        fuelEntryId: 'fe-4',
        odoKm: 2360,
        litros: 14,
        tanqueCheio: true,
        postoNome: 'Posto Alternativo MS',
        dataHora: '2027-01-15T13:00:00Z',
        coords: null,
      },
    })
    expect(subHighway.kind).toBe('suggest_substitute')
    if (subHighway.kind === 'suggest_substitute') {
      expect(subHighway.candidateStop.id).toBe('h1')
      expect(subHighway.estimatedRoadbookKm).toBe(260)
      expect(subHighway.activeDayNumber).toBe(1)
      expect(subHighway.suggestedOrderAfterStopId).toBe('h1')
    }

    // Caso 3: nenhum posto planejado pendente -> improvised_only
    const noPendingFuel = highwayStops.map((s) =>
      s.tipo === 'abastecimento' ? { ...s, status_parada: 'substituida' as const } : s,
    )
    const impOnly = evaluateRefuelAgainstRoadbook({
      trip: cityTrip,
      stops: noPendingFuel,
      fuelEvent: {
        fuelEntryId: 'fe-5',
        odoKm: 2400,
        litros: 10,
        tanqueCheio: true,
        postoNome: 'Posto Extra',
        dataHora: '2027-01-15T14:00:00Z',
        coords: null,
      },
    })
    expect(impOnly.kind).toBe('improvised_only')
  })

  it('não reseta autonomia para tanque cheio em parada improvisada concluída com abastecimento parcial vinculado e lê GPS de observações', () => {
    const stops = [
      makeStop({ id: 's1', ordem: 1, tipo: 'saida', km_previsto: 0, checkin_em: '2027-01-15T10:00:00Z', checkin_odo_km: 2100 }),
      makeStop({
        id: 's-imp',
        ordem: 2,
        titulo: 'Abastecimento - Posto Emergência',
        tipo: 'abastecimento',
        improvisada: true,
        status_parada: 'concluida',
        checkin_em: '2027-01-15T12:00:00Z',
        checkin_odo_km: 2300,
        km_previsto: 200,
      }),
      makeStop({
        id: 's3',
        ordem: 3,
        titulo: 'Posto 2',
        tipo: 'abastecimento',
        km_previsto: 280,
        latitude: -21.780334,
        longitude: -52.152482,
      }),
      makeStop({ id: 's4', ordem: 4, titulo: 'Maringá', tipo: 'hospedagem', km_previsto: 400 }),
    ]

    // Parcial de 6 L no km 200 (vinculado via parada_id = 's-imp'):
    // Restava 50 km + (6 * 15 = 90 km) = 140 km -> alcance máx 340 km (não 450!)
    const partialLinked = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops,
      linkedEntries: [
        makeFuel({
          id: 'fp',
          parada_id: 's-imp',
          odo_km: 2300,
          tanque_cheio: false,
          litros: 6,
        }),
      ],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
    })
    expect(partialLinked.maxReachableRoadbookKm).toBe(340)
    expect(partialLinked.fuelStopUrgencyById.s3).toBe('critico')

    // Calibração via GPS salvo em observacoes quando odo_km === null e currentCoords não é passado
    const gpsFromObs = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops: stops.filter((s) => s.id !== 's-imp'),
      linkedEntries: [
        makeFuel({
          id: 'fgps',
          odo_km: null,
          falta_painel: true,
          tanque_cheio: true,
          observacoes: 'Sem painel | GPS: -21.78035, -52.15249',
        }),
      ],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
    })
    expect(gpsFromObs.calibratedBy).toBe('gps')
    expect(gpsFromObs.currentRoadbookKm).toBe(280)
  })
})

describe('simulação completa da expedição real e Modo Pilotagem', () => {
  it('Cenário 1: atraso de 45 min + troca de fuso MS→SP/PR + Modo Pilotagem e aviso WhatsApp', () => {
    const delayedStartMs = buildZonedDateMs('2027-01-15', '06:45', 'America/Campo_Grande')!
    const stops = [
      makeStop({
        id: 'd1-s1',
        ordem: 1,
        titulo: 'Saída Campo Grande',
        tipo: 'saida',
        horario_previsto: '06:00',
        local_busca: 'Campo Grande - MS',
        latitude: -20.41735,
        longitude: -54.638389,
        km_previsto: 0,
        checkin_em: new Date(delayedStartMs).toISOString(),
        checkin_odo_km: 2100,
      }),
      makeStop({
        id: 'd1-s2',
        ordem: 2,
        titulo: 'Auto Posto R.A Ipiranga',
        tipo: 'abastecimento',
        local_busca: 'Santa Rita do Pardo - MS',
        latitude: -21.305664,
        longitude: -52.823934,
        km_previsto: 243,
        tempo_parada_min: 15,
      }),
      makeStop({
        id: 'd1-s3',
        ordem: 3,
        titulo: 'Posto da Ponte',
        tipo: 'abastecimento',
        local_busca: 'Presidente Epitácio - SP',
        latitude: -21.780334,
        longitude: -52.152482,
        km_previsto: 341,
        tempo_parada_min: 50,
      }),
      makeStop({
        id: 'd1-s4',
        ordem: 4,
        titulo: 'Maringá (Pernoite)',
        tipo: 'hospedagem',
        local_busca: 'Maringá - PR',
        latitude: -23.421,
        longitude: -51.933056,
        km_previsto: 601,
      }),
    ]

    const timeline = computeTripDynamicTimeline({
      trip: baseTrip,
      stops,
      nowMs: delayedStartMs,
    })
    const autonomy = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops,
      linkedEntries: [],
      safeAutonomyKm: 255,
      avgKmPerL: 15,
    })
    const snapshot = computeRidingModeSnapshot({
      trip: baseTrip,
      stops,
      timeline,
      autonomy,
    })

    expect(snapshot.activeDayNumber).toBe(1)
    expect(snapshot.lastCompletedStop?.id).toBe('d1-s1')
    expect(snapshot.nextStop?.id).toBe('d1-s2')
    expect(snapshot.nextStopRemainingKm).toBe(243)
    expect(snapshot.nextStopEta?.delayMinutes).toBe(45)
    expect(snapshot.completedCountInDay).toBe(1)
    expect(snapshot.pendingCountInDay).toBe(3)
    expect(snapshot.totalActiveCountInDay).toBe(4)

    const msg = buildFamilyStatusWhatsAppMessage({
      tripTitle: baseTrip.titulo,
      vehicleLabel: 'IBEX 700',
      lastCompletedStop: snapshot.lastCompletedStop,
      nextStop: snapshot.nextStop,
      nextStopEta: snapshot.nextStopEta,
      nextStopRemainingKm: snapshot.nextStopRemainingKm,
      dayEndStop: snapshot.dayEndStop,
      dayEndEta: snapshot.dayEndEta,
      rainMode: false,
    })
    expect(msg).toContain('IBEX 700')
    expect(msg).toContain('Saída Campo Grande')
    expect(msg).toContain('Auto Posto R.A Ipiranga')
    expect(msg).toContain(snapshot.nextStopEta!.estimatedLocalTime!)
    expect(buildFamilyStatusWhatsAppUrl({
      tripTitle: baseTrip.titulo,
      nextStop: snapshot.nextStop,
    })).toMatch(/^https:\/\/wa\.me\/\?text=/)
  })

  it('Cenário 2: posto trocado (esqueceu R.A Ipiranga km 243, abasteceu no km 260) exclui substituído da rota restante', () => {
    const stops = [
      makeStop({
        id: 'p0',
        ordem: 1,
        titulo: 'Saída Campo Grande',
        tipo: 'saida',
        km_previsto: 0,
        checkin_em: '2027-01-15T10:00:00Z',
        checkin_odo_km: 2100,
        latitude: -20.41735,
        longitude: -54.638389,
      }),
      makeStop({
        id: 'p1',
        ordem: 2,
        titulo: 'Auto Posto R.A Ipiranga',
        tipo: 'abastecimento',
        km_previsto: 243,
        latitude: -21.305664,
        longitude: -52.823934,
      }),
      makeStop({
        id: 'p2',
        ordem: 3,
        titulo: 'Posto da Ponte',
        tipo: 'abastecimento',
        km_previsto: 341,
        latitude: -21.780334,
        longitude: -52.152482,
      }),
      makeStop({
        id: 'p3',
        ordem: 4,
        titulo: 'Maringá',
        tipo: 'hospedagem',
        km_previsto: 601,
        latitude: -23.421,
        longitude: -51.933056,
      }),
    ]

    const decision = evaluateRefuelAgainstRoadbook({
      trip: baseTrip,
      stops,
      fuelEvent: {
        fuelEntryId: 'f-sub',
        odoKm: 2360,
        litros: 15,
        tanqueCheio: true,
        postoNome: 'Posto Alternativo KM 260',
        dataHora: '2027-01-15T13:15:00Z',
        coords: null,
      },
    })
    expect(decision.kind).toBe('suggest_substitute')
    if (decision.kind !== 'suggest_substitute') return
    expect(decision.candidateStop.id).toBe('p1')

    // Aplica substituição: marca p1 como substituída e adiciona p-imp concluída no km 260
    const updatedStops: TripStopRecord[] = [
      ...stops.map((s) => (s.id === 'p1' ? { ...s, status_parada: 'substituida' as const } : s)),
      makeStop({
        id: 'p-imp',
        ordem: 2,
        titulo: 'Abastecimento - Posto Alternativo KM 260',
        tipo: 'abastecimento',
        improvisada: true,
        status_parada: 'concluida',
        km_previsto: 260,
        checkin_em: '2027-01-15T13:15:00Z',
        checkin_odo_km: 2360,
      }),
    ]

    // Com tanque cheio (alcance 250 km -> 510 km), Posto da Ponte (341 km) tem folga? Maringá está em 601 km -> recomendado/folga!
    const fullAutonomy = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops: updatedStops,
      linkedEntries: [
        makeFuel({ id: 'f-sub', parada_id: 'p-imp', odo_km: 2360, tanque_cheio: true, litros: 15 }),
      ],
      safeAutonomyKm: 250,
      avgKmPerL: 15,
    })
    expect(fullAutonomy.maxReachableRoadbookKm).toBe(510)
    expect(fullAutonomy.fuelStopUrgencyById.p2).toBe('critico') // Maringá (601) > 510, então precisa parar no Posto da Ponte!

    // Com tanque cheio + alcance 380 km -> alcança 640 km (39 km de margem >= 25 km), Posto da Ponte vira folga
    const longRange = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops: updatedStops,
      linkedEntries: [
        makeFuel({ id: 'f-sub', parada_id: 'p-imp', odo_km: 2360, tanque_cheio: true, litros: 15 }),
      ],
      safeAutonomyKm: 380,
      avgKmPerL: 20,
    })
    expect(longRange.fuelStopUrgencyById.p2).toBe('folga')

    // Parcial de 5 L no km 260 (alcance já negativo/baixo antes -> só +75 km) -> alerta vermelho
    const partialAutonomy = computeTripDynamicAutonomy({
      trip: baseTrip,
      stops: updatedStops,
      linkedEntries: [
        makeFuel({ id: 'f-sub-p', parada_id: 'p-imp', odo_km: 2360, tanque_cheio: false, litros: 5 }),
      ],
      safeAutonomyKm: 265,
      avgKmPerL: 15,
    })
    expect(partialAutonomy.alerts.length).toBeGreaterThan(0)

    // Rota restante do dia exclui o posto substituído (p1)
    const remainingRoute = buildRemainingDayRouteInfo(updatedStops)
    expect(remainingRoute?.isRemainingOnly).toBe(true)
    const decodedUrl = decodeURIComponent(remainingRoute!.url)
    expect(decodedUrl).not.toContain('-21.305664,-52.823934')
    expect(decodedUrl).toContain('-21.780334,-52.152482')
  })

  it('Cenário 3: atraso severo (+6h) antes de Maringá protege pernoite e alerta pôr do sol', () => {
    const startMs = buildZonedDateMs('2027-01-15', '06:00', 'America/Campo_Grande')!
    const stops = [
      makeStop({
        id: 'm0',
        ordem: 1,
        titulo: 'Saída Campo Grande',
        tipo: 'saida',
        horario_previsto: '06:00',
        local_busca: 'Campo Grande - MS',
        km_previsto: 0,
        checkin_em: new Date(startMs).toISOString(),
      }),
      makeStop({
        id: 'm1',
        ordem: 2,
        titulo: 'Maringá (Pernoite)',
        tipo: 'hospedagem',
        local_busca: 'Maringá - PR',
        latitude: -23.421,
        longitude: -51.933056,
        km_previsto: 601,
      }),
    ]

    const delayedTimeline = computeTripDynamicTimeline({
      trip: baseTrip,
      stops,
      nowMs: startMs,
      extraDelayMin: 360, // +6h por pane (chega ~20:04 BRT, após pôr do sol em jan ~19:20)
    })
    expect(isProtectedStopBinding(resolveStopBinding(stops[1]!))).toBe(true)
    expect(delayedTimeline.byStopId.m1?.arrivesAfterSunset).toBe(true)

    const snapshot = computeRidingModeSnapshot({
      trip: baseTrip,
      stops,
      timeline: delayedTimeline,
      autonomy: null,
    })
    expect(snapshot.activeAlerts.some((a) => a.tone === 'amber' && a.label.includes('pôr do sol'))).toBe(true)

    // Só sai da linha do tempo quando usuário desmarca explicitamente
    const overridden = computeTripDynamicTimeline({
      trip: baseTrip,
      stops,
      nowMs: startMs,
      extraDelayMin: 360,
      skippedStopIdsOverride: ['m1'],
    })
    expect(overridden.byStopId.m1?.status).toBe('pulada')
  })

  it('Cenário 4: chuva na serra (Rastro da Serpente) + compromisso na CFMOTO Brava Motors (12:30)', () => {
    const stops = [
      makeStop({
        id: 'c1',
        dia_numero: 4,
        ordem: 1,
        data_prevista: '2027-01-18',
        titulo: 'Saída Ponta Grossa',
        tipo: 'saida',
        horario_previsto: '07:30',
        local_busca: 'Ponta Grossa - PR',
        km_previsto: 0,
      }),
      makeStop({
        id: 'c2',
        dia_numero: 4,
        ordem: 2,
        data_prevista: '2027-01-18',
        titulo: 'Serpenteando Café',
        tipo: 'ponto_turistico',
        local_busca: 'Bocaiúva do Sul - PR',
        km_previsto: 160,
        perfil_terreno: 'serra',
        tempo_parada_min: 30,
      }),
      makeStop({
        id: 'c3',
        dia_numero: 4,
        ordem: 3,
        data_prevista: '2027-01-18',
        titulo: 'CFMOTO Brava Motors',
        tipo: 'chegada',
        local_busca: 'Curitiba - PR',
        latitude: -25.4525,
        longitude: -49.2789,
        km_previsto: 220,
        perfil_terreno: 'serra',
        compromisso_ate: '12:30',
      }),
    ]

    const rainTrip = { ...baseTrip, modo_chuva: true }
    const rainTimeline = computeTripDynamicTimeline({
      trip: rainTrip,
      stops,
      nowMs: buildZonedDateMs('2027-01-18', '07:30', 'America/Sao_Paulo')!,
    })
    expect(rainTimeline.byStopId.c2?.effectiveSpeedKmh).toBe(36)
    expect(rainTimeline.byStopId.c3?.missesHardDeadline).toBe(true)

    const skippedStops = stops.map((s) =>
      s.id === 'c2' ? { ...s, status_parada: 'pulada' as const } : s,
    )
    const afterSkipTimeline = computeTripDynamicTimeline({
      trip: rainTrip,
      stops: skippedStops,
      nowMs: buildZonedDateMs('2027-01-18', '07:30', 'America/Sao_Paulo')!,
    })
    expect(
      afterSkipTimeline.byStopId.c3!.estimatedArrivalMs! <
        rainTimeline.byStopId.c3!.estimatedArrivalMs!,
    ).toBe(true)

    const snapshot = computeRidingModeSnapshot({
      trip: rainTrip,
      stops: skippedStops,
      timeline: afterSkipTimeline,
      autonomy: null,
    })
    expect(snapshot.nextStop?.id).toBe('c3')
    expect(snapshot.activeAlerts.some((a) => a.tone === 'red' && a.label.includes('12:30'))).toBe(true)
    expect(snapshot.activeAlerts.some((a) => a.tone === 'amber' && a.label.includes('Modo Chuva'))).toBe(true)
  })

  it('Cenário 5: parada anterior esquecida não faz GPS voltar e conclusão do último ponto retorna nextStop null', () => {
    const stops = [
      makeStop({ id: 's1', ordem: 1, tipo: 'saida', km_previsto: 0, checkin_em: '2027-01-15T10:00:00Z' }),
      makeStop({ id: 's2', ordem: 2, titulo: 'Posto 1 Esquecido', tipo: 'abastecimento', km_previsto: 100 }),
      makeStop({ id: 's3', ordem: 3, titulo: 'Posto 2', tipo: 'abastecimento', km_previsto: 200, checkin_em: '2027-01-15T12:00:00Z' }),
      makeStop({ id: 's4', ordem: 4, titulo: 'Destino Final', tipo: 'chegada', km_previsto: 300 }),
    ]

    const tl1 = computeTripDynamicTimeline({ trip: baseTrip, stops })
    const snap1 = computeRidingModeSnapshot({ trip: baseTrip, stops, timeline: tl1, autonomy: null })
    expect(snap1.nextStop?.id).toBe('s4')
    expect(snap1.missedEarlierStops.map((s) => s.id)).toEqual(['s2'])

    const finishedStops = stops.map((s) =>
      s.id === 's4' ? { ...s, checkin_em: '2027-01-15T13:30:00Z' } : s,
    )
    const tl2 = computeTripDynamicTimeline({ trip: baseTrip, stops: finishedStops })
    const snap2 = computeRidingModeSnapshot({ trip: baseTrip, stops: finishedStops, timeline: tl2, autonomy: null })
    expect(snap2.nextStop).toBeNull()
    expect(snap2.missedEarlierStops.map((s) => s.id)).toEqual(['s2'])
  })

  it('Cenário 6: virada de dia após check-in no pernoite preenche dayCompletedTransition', () => {
    const stops = [
      makeStop({ id: 'd1-1', dia_numero: 1, ordem: 1, data_prevista: '2027-01-15', tipo: 'saida', horario_previsto: '06:00', km_previsto: 0, checkin_em: '2027-01-15T10:00:00Z' }),
      makeStop({ id: 'd1-2', dia_numero: 1, ordem: 2, data_prevista: '2027-01-15', titulo: 'Maringá (Pernoite)', tipo: 'hospedagem', km_previsto: 601, checkin_em: '2027-01-15T20:00:00Z' }),
      makeStop({ id: 'd2-1', dia_numero: 2, ordem: 1, data_prevista: '2027-01-16', titulo: 'Saída Maringá', tipo: 'saida', horario_previsto: '07:00', km_previsto: 601 }),
      makeStop({ id: 'd2-2', dia_numero: 2, ordem: 2, data_prevista: '2027-01-16', titulo: 'Ponta Grossa', tipo: 'hospedagem', km_previsto: 920 }),
    ]

    const tl = computeTripDynamicTimeline({ trip: baseTrip, stops })
    const snap = computeRidingModeSnapshot({ trip: baseTrip, stops, timeline: tl, autonomy: null })

    expect(snap.dayCompletedTransition).toMatchObject({
      completedDayNumber: 1,
      completedStopTitle: 'Maringá (Pernoite)',
      nextDayNumber: 2,
      nextDayDateIso: '2027-01-16',
      nextDayStartTime: '07:00',
    })
  })
})

