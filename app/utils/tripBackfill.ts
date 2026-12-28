import type { TripRecord, TripStopRecord } from '~/utils/tripHelpers'

function normalizeMatchText(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') {
    return ''
  }
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Extrai horários no início de observações de paradas legadas
 * (ex.: "05h39 – 06h15", "~12h51", "04h00", "06:00 - 06:30").
 */
export function extractScheduleTimeFromText(text: string | null | undefined): string | null {
  if (!text || typeof text !== 'string') {
    return null
  }
  const trimmed = text.trim()
  if (!trimmed) {
    return null
  }

  const rangeOrSingleRegex =
    /^(?:hor[aá]rio(?:\s+previsto)?\s*[:\-]?\s*)?(~?\s*\d{1,2}[h:]\d{2}(?:\s*[–\-a]\s*~?\s*\d{1,2}[h:]\d{2})?)/i
  const match = rangeOrSingleRegex.exec(trimmed)
  if (!match || !match[1]) {
    return null
  }

  return match[1]
    .replace(/\s*[–\-]\s*/g, '–')
    .replace(/\s+/g, '')
    .replace(/^~/, '~')
    .slice(0, 40)
}

export function isRotaBikerCuritibaTrip(
  trip: Pick<TripRecord, 'titulo' | 'origem' | 'destino' | 'observacoes'>,
): boolean {
  const haystack = normalizeMatchText(
    [trip.titulo, trip.origem, trip.destino, trip.observacoes].filter(Boolean).join(' '),
  )
  if (!haystack) {
    return false
  }
  if (haystack.includes('rota biker') || haystack.includes('brava motors')) {
    return true
  }
  return (
    haystack.includes('campo grande') &&
    haystack.includes('curitiba') &&
    (haystack.includes('maringa') || haystack.includes('ponta grossa') || haystack.includes('1570'))
  )
}

export function inferLegacyTripDates(
  trip: Pick<
    TripRecord,
    'titulo' | 'origem' | 'destino' | 'observacoes' | 'data_prevista_inicio' | 'data_prevista_fim'
  >,
): { data_prevista_inicio: string; data_prevista_fim: string } | null {
  if (trip.data_prevista_inicio || trip.data_prevista_fim) {
    return null
  }
  if (isRotaBikerCuritibaTrip(trip)) {
    return {
      data_prevista_inicio: '2027-01-15',
      data_prevista_fim: '2027-01-18',
    }
  }
  return null
}

type MinimalStopForInference = Pick<
  TripStopRecord,
  'titulo' | 'tipo' | 'dia_numero' | 'local_busca' | 'observacoes' | 'data_prevista' | 'horario_previsto'
> & {
  latitude?: number | null
  longitude?: number | null
}

interface RotaBikerStopInference {
  data_prevista: string
  horario_previsto: string
  latitude: number
  longitude: number
}

function matchRotaBikerStop(
  stop: MinimalStopForInference,
): RotaBikerStopInference | null {
  const text = normalizeMatchText(
    [stop.titulo, stop.local_busca, stop.observacoes].filter(Boolean).join(' '),
  )
  const titleText = normalizeMatchText(stop.titulo)

  // Sexta (15/01/2027): Campo Grande -> Maringá
  if (
    text.includes('santa gertrudes') ||
    text.includes('vila nasser') ||
    ((stop.tipo === 'saida' || titleText.includes('saida')) && text.includes('campo grande'))
  ) {
    return {
      data_prevista: '2027-01-15',
      horario_previsto: '06h00 (MS)',
      latitude: -20.41735,
      longitude: -54.638389,
    }
  }

  if (text.includes('santa rita') || text.includes('posto r.a') || text.includes('r.a ipiranga') || (text.includes('ipiranga') && text.includes('ms-338'))) {
    return {
      data_prevista: '2027-01-15',
      horario_previsto: '06h–22h',
      latitude: -21.305664,
      longitude: -52.823934,
    }
  }

  if (text.includes('epitacio') || text.includes('posto da ponte')) {
    return {
      data_prevista: '2027-01-15',
      horario_previsto: 'Almoço (24h)',
      latitude: -21.780334,
      longitude: -52.152482,
    }
  }

  // Sábado (16/01/2027): Passeio em Maringá
  if (text.includes('passeio') && text.includes('maringa')) {
    return {
      data_prevista: '2027-01-16',
      horario_previsto: 'Passeio / tanque cheio',
      latitude: -23.421,
      longitude: -51.933056,
    }
  }

  // Domingo (17/01/2027): Rota Biker Dia 1 (Maringá -> Ponta Grossa)
  if ((stop.tipo === 'saida' || titleText.includes('saida')) && text.includes('maringa')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '04h00',
      latitude: -23.421,
      longitude: -51.933056,
    }
  }

  if (text.includes('mapy') || text.includes('maua da serra')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '05h39–06h15',
      latitude: -23.9016,
      longitude: -51.2285,
    }
  }

  if (text.includes('rota 218') || text.includes('carlopolis')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '10h32–10h47',
      latitude: -23.4278,
      longitude: -49.7214,
    }
  }

  if (text.includes('pro tork') || text.includes('siqueira campos')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '11h44–12h44',
      latitude: -23.6889,
      longitude: -49.8256,
    }
  }

  if (text.includes('rota 090') || text.includes('pirai do sul')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '14h55–15h15',
      latitude: -24.5322,
      longitude: -49.9439,
    }
  }

  if (text.includes('rota 513') || text.includes('itaiacoca')) {
    return {
      data_prevista: '2027-01-17',
      horario_previsto: '16h40–16h55',
      latitude: -25.118,
      longitude: -49.932,
    }
  }

  // Segunda (18/01/2027): Rota Biker Dia 2 (Ponta Grossa -> Curitiba)
  if ((stop.tipo === 'saida' || titleText.includes('saida')) && text.includes('ponta grossa')) {
    return {
      data_prevista: '2027-01-18',
      horario_previsto: '07h30',
      latitude: -25.0945,
      longitude: -50.1633,
    }
  }

  if (text.includes('serpenteando') || text.includes('bocaiuva')) {
    return {
      data_prevista: '2027-01-18',
      horario_previsto: '11h01–11h16',
      latitude: -25.1742,
      longitude: -49.0911,
    }
  }

  if (
    text.includes('brava motors') ||
    text.includes('westphalen') ||
    ((stop.tipo === 'chegada' || titleText.includes('chegada')) && text.includes('curitiba'))
  ) {
    return {
      data_prevista: '2027-01-18',
      horario_previsto: '~12h51',
      latitude: -25.4561,
      longitude: -49.2672,
    }
  }

  // Pernoites/chegadas de Maringá (15/01 ou sábado 16/01)
  if (titleText.includes('maringa')) {
    if (stop.tipo === 'hospedagem' || text.includes('pernoite') || text.includes('chegada') || stop.dia_numero === 1) {
      return {
        data_prevista: '2027-01-15',
        horario_previsto: '15h30–17h00',
        latitude: -23.421,
        longitude: -51.933056,
      }
    }
    return {
      data_prevista: '2027-01-16',
      horario_previsto: 'Passeio / tanque cheio',
      latitude: -23.421,
      longitude: -51.933056,
    }
  }

  // Pernoite em Ponta Grossa (17/01)
  if (titleText.includes('ponta grossa')) {
    if (stop.tipo === 'hospedagem' || text.includes('pernoite') || text.includes('chegada') || text.includes('17h15')) {
      return {
        data_prevista: '2027-01-17',
        horario_previsto: '~17h15',
        latitude: -25.0945,
        longitude: -50.1633,
      }
    }
    return {
      data_prevista: '2027-01-18',
      horario_previsto: '07h30',
      latitude: -25.0945,
      longitude: -50.1633,
    }
  }

  return null
}

function inferRotaBikerDayFallbackDate(
  dayNumber: number,
  allStops: readonly Pick<TripStopRecord, 'dia_numero' | 'titulo'>[],
): string | null {
  for (const candidate of allStops) {
    if (candidate.dia_numero !== dayNumber) {
      continue
    }
    const matched = matchRotaBikerStop({
      titulo: candidate.titulo,
      tipo: 'parada',
      dia_numero: candidate.dia_numero,
      local_busca: null,
      observacoes: null,
      data_prevista: null,
      horario_previsto: null,
    })
    if (matched) {
      return matched.data_prevista
    }
  }
  return null
}

const SUPERSEDED_ROTA_BIKER_COORDS: ReadonlyArray<{ lat: number; lng: number }> = [
  { lat: -21.303027, lng: -52.826224 }, // JM Rações / MS-338, 1617 (antes do pino exato do Auto Posto R.A Ipiranga)
  { lat: -21.766858, lng: -52.109643 }, // Centro de Pres. Epitácio / Rancho Tudo do Pai
  { lat: -21.7801, lng: -52.1524 }, // Estimativa anterior da ponte (antes do pino exato do Posto da Ponte)
]

function isSupersededRotaBikerCoords(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false
  }
  return SUPERSEDED_ROTA_BIKER_COORDS.some(
    (legacy) => Math.abs(lat - legacy.lat) <= 0.0001 && Math.abs(lng - legacy.lng) <= 0.0001,
  )
}

export function inferLegacyStopSchedule(
  trip: Pick<TripRecord, 'titulo' | 'origem' | 'destino' | 'observacoes' | 'data_prevista_inicio'>,
  stop: MinimalStopForInference,
  allStops: readonly Pick<TripStopRecord, 'dia_numero' | 'titulo'>[],
): { data_prevista?: string; horario_previsto?: string; latitude?: number; longitude?: number } | null {
  const isRotaBiker = isRotaBikerCuritibaTrip(trip)
  const missingCoords = stop.latitude == null || stop.longitude == null
  const hasSupersededCoords =
    isRotaBiker && isSupersededRotaBikerCoords(stop.latitude, stop.longitude)
  const needsCoordUpdate = missingCoords || hasSupersededCoords
  if (stop.data_prevista && stop.horario_previsto && (!isRotaBiker || !needsCoordUpdate)) {
    return null
  }

  const patch: {
    data_prevista?: string
    horario_previsto?: string
    latitude?: number
    longitude?: number
  } = {}
  const obsTime = extractScheduleTimeFromText(stop.observacoes)

  if (isRotaBiker) {
    const matched = matchRotaBikerStop(stop)
    if (!stop.data_prevista) {
      const inferredDate = matched?.data_prevista ?? inferRotaBikerDayFallbackDate(stop.dia_numero, allStops)
      if (inferredDate) {
        patch.data_prevista = inferredDate
      }
    }
    if (!stop.horario_previsto) {
      const inferredTime = obsTime ?? matched?.horario_previsto ?? null
      if (inferredTime) {
        patch.horario_previsto = inferredTime
      }
    }
    if (
      needsCoordUpdate &&
      matched &&
      (stop.latitude !== matched.latitude || stop.longitude !== matched.longitude)
    ) {
      patch.latitude = matched.latitude
      patch.longitude = matched.longitude
    }
  } else if (!stop.horario_previsto && obsTime) {
    patch.horario_previsto = obsTime
  }

  return Object.keys(patch).length > 0 ? patch : null
}
