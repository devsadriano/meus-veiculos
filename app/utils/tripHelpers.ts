import type { Tables } from '~/types/database.types'
import type { FuelEntryRecord } from '~/utils/fuelCalculations'

export type TripStatus = 'planejada' | 'em_andamento' | 'concluida'
export type TripStopType =
  | 'saida'
  | 'abastecimento'
  | 'descanso'
  | 'ponto_turistico'
  | 'pedagio'
  | 'hospedagem'
  | 'parada'
  | 'chegada'
export type TripChecklistCategory =
  | 'moto_veiculo'
  | 'documentos'
  | 'bagagem'
  | 'seguranca'
  | 'geral'
export type TripExpenseCategory =
  | 'pedagio'
  | 'hospedagem'
  | 'alimentacao'
  | 'manutencao'
  | 'passeio'
  | 'outros'

export type TripRecord = Tables<'viagens'>
export type TripStopRecord = Tables<'paradas_viagem'>
export type TripChecklistRecord = Tables<'checklists'>
export type TripPhotoRecord = Tables<'fotos_viagem'>
export type TripExpenseRecord = Tables<'gastos_viagem'>

export interface DefaultChecklistPresetItem {
  categoria: TripChecklistCategory
  titulo: string
  ordem: number
}

export interface GroupedDayStops {
  dayNumber: number
  stops: TripStopRecord[]
}

export interface RoadbookAutonomyAlert {
  stopId: string
  stopTitle: string
  kmPrevisto: number
  gapKm: number
  safeAutonomyKm: number
}

export interface WazeTripNavigationTarget {
  url: string
  targetLabel: string
  isIntermediateStop: boolean
}

export interface TripNextNavigationTarget {
  googleMapsUrl: string
  wazeUrl: string
  targetLabel: string
  isIntermediateStop: boolean
  activeDayNumber: number | null
}

export interface PrimaryMapsRouteTarget {
  url: string
  label: string
  isDayRoute: boolean
  dayNumber: number | null
}

export interface TripDateRangeSummary {
  startIso: string | null
  endIso: string | null
  isRealized: boolean
  durationDays: number | null
  rangeLabel: string | null
  countdownLabel: string | null
  countdownTone: 'emerald' | 'amber' | 'cyan' | null
}

const WEEKDAY_SHORT_PT_BR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

function parseIsoDateUtc(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

export function extractIsoDate(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  const datePart = trimmed.slice(0, 10)
  return parseIsoDateUtc(datePart) ? datePart : null
}

function addDaysToIsoDate(isoDate: string, days: number): string | null {
  const base = parseIsoDateUtc(isoDate)
  if (!base || !Number.isFinite(days)) {
    return null
  }
  const next = new Date(base.getTime() + Math.round(days) * 86_400_000)
  const y = String(next.getUTCFullYear()).padStart(4, '0')
  const m = String(next.getUTCMonth() + 1).padStart(2, '0')
  const d = String(next.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatTripIsoDateBr(
  isoDate: string | null | undefined,
  options?: { includeWeekday?: boolean; omitYear?: boolean },
): string | null {
  const normalized = extractIsoDate(isoDate)
  if (!normalized) {
    return null
  }
  const date = parseIsoDateUtc(normalized)
  if (!date) {
    return null
  }
  const dd = String(date.getUTCDate()).padStart(2, '0')
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = String(date.getUTCFullYear())
  const base = options?.omitYear ? `${dd}/${mm}` : `${dd}/${mm}/${yyyy}`
  if (options?.includeWeekday) {
    return `${WEEKDAY_SHORT_PT_BR[date.getUTCDay()]}, ${base}`
  }
  return base
}

function diffIsoDaysUtc(fromIso: string, toIso: string): number | null {
  const a = parseIsoDateUtc(fromIso)
  const b = parseIsoDateUtc(toIso)
  if (!a || !b) {
    return null
  }
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

export function resolveTripDayDateIso(
  trip: Pick<TripRecord, 'data_prevista_inicio' | 'data_inicio'>,
  dayNumber: number,
  dayStops?: readonly Pick<TripStopRecord, 'data_prevista'>[],
): string | null {
  const explicitStopDate = dayStops
    ?.map((s) => extractIsoDate(s.data_prevista))
    .find((d): d is string => Boolean(d))
  if (explicitStopDate) {
    return explicitStopDate
  }
  const baseStart = extractIsoDate(trip.data_prevista_inicio) ?? extractIsoDate(trip.data_inicio)
  if (!baseStart) {
    return null
  }
  const offset = Math.max(1, Math.round(dayNumber || 1)) - 1
  return addDaysToIsoDate(baseStart, offset)
}

export function resolveStopDateIso(
  trip: Pick<TripRecord, 'data_prevista_inicio' | 'data_inicio'>,
  stop: Pick<TripStopRecord, 'data_prevista' | 'dia_numero'>,
): string | null {
  const explicit = extractIsoDate(stop.data_prevista)
  if (explicit) {
    return explicit
  }
  const baseStart = extractIsoDate(trip.data_prevista_inicio) ?? extractIsoDate(trip.data_inicio)
  if (!baseStart) {
    return null
  }
  const offset = Math.max(1, Math.round(stop.dia_numero || 1)) - 1
  return addDaysToIsoDate(baseStart, offset)
}

export function getTripDateRangeSummary(
  trip: Pick<
    TripRecord,
    'status' | 'data_prevista_inicio' | 'data_prevista_fim' | 'data_inicio' | 'data_fim'
  >,
  stops?: readonly Pick<TripStopRecord, 'dia_numero' | 'data_prevista'>[],
  todayIso?: string,
): TripDateRangeSummary {
  const plannedStart = extractIsoDate(trip.data_prevista_inicio)
  const plannedEnd = extractIsoDate(trip.data_prevista_fim)
  const realStart = extractIsoDate(trip.data_inicio)
  const realEnd = extractIsoDate(trip.data_fim)

  let startIso: string | null = null
  let endIso: string | null = null
  let isRealized = false

  if (trip.status === 'concluida' && (realStart || realEnd)) {
    startIso = realStart ?? plannedStart
    endIso = realEnd ?? plannedEnd
    isRealized = true
  } else {
    startIso = plannedStart ?? realStart
    endIso = plannedEnd
    if (!endIso && startIso && stops && stops.length > 0) {
      const explicitDates = stops
        .map((s) => extractIsoDate(s.data_prevista))
        .filter((d): d is string => Boolean(d))
        .sort()
      const maxExplicitEnd = explicitDates[explicitDates.length - 1] ?? null
      const maxDay = stops.reduce((max, s) => Math.max(max, s.dia_numero || 1), 1)
      const derivedByDay = maxDay > 1 ? addDaysToIsoDate(startIso, maxDay - 1) : null
      if (maxExplicitEnd && derivedByDay) {
        endIso = maxExplicitEnd > derivedByDay ? maxExplicitEnd : derivedByDay
      } else {
        endIso = maxExplicitEnd ?? derivedByDay
      }
    }
  }

  let durationDays: number | null = null
  if (startIso && endIso) {
    const diff = diffIsoDaysUtc(startIso, endIso)
    if (diff !== null && diff >= 0) {
      durationDays = diff + 1
    }
  } else if (startIso) {
    durationDays = 1
  }

  let rangeLabel: string | null = null
  if (startIso && endIso && endIso !== startIso) {
    const startBr = formatTripIsoDateBr(startIso)
    const endBr = formatTripIsoDateBr(endIso)
    const durTxt = durationDays && durationDays > 1 ? ` (${durationDays} dias)` : ''
    rangeLabel = `${startBr} → ${endBr}${durTxt}`
  } else if (startIso) {
    rangeLabel = formatTripIsoDateBr(startIso)
  } else if (endIso) {
    rangeLabel = `Até ${formatTripIsoDateBr(endIso)}`
  }

  let countdownLabel: string | null = null
  let countdownTone: 'emerald' | 'amber' | 'cyan' | null = null
  if (trip.status === 'planejada' && plannedStart) {
    const refToday =
      extractIsoDate(todayIso) ??
      (() => {
        const now = new Date()
        const y = String(now.getFullYear()).padStart(4, '0')
        const m = String(now.getMonth() + 1).padStart(2, '0')
        const d = String(now.getDate()).padStart(2, '0')
        return `${y}-${m}-${d}`
      })()
    const days = diffIsoDaysUtc(refToday, plannedStart)
    if (days !== null) {
      if (days === 0) {
        countdownLabel = 'Saída hoje!'
        countdownTone = 'emerald'
      } else if (days === 1) {
        countdownLabel = 'Saída amanhã!'
        countdownTone = 'emerald'
      } else if (days > 1) {
        countdownLabel = `Faltam ${days} dias`
        countdownTone = days <= 7 ? 'amber' : 'cyan'
      } else {
        const overdue = Math.abs(days)
        countdownLabel = `Prevista há ${overdue} dia${overdue === 1 ? '' : 's'}`
        countdownTone = 'amber'
      }
    }
  }

  return {
    startIso,
    endIso,
    isRealized,
    durationDays,
    rangeLabel,
    countdownLabel,
    countdownTone,
  }
}

export interface TripSummaryMetrics {
  totalAbastecimentos: number
  totalLitros: number
  totalGasto: number
  totalGastosExtras: number
  totalGastoGeral: number
  gastosPorCategoria: Record<TripExpenseCategory, number>
  precoMedioLitro: number | null
  distanciaKm: number | null
  mediaKmPorL: number | null
  custoPorKm: number | null
  custoGeralPorKm: number | null
  paradasConcluidas: number
  totalParadas: number
  checklistConcluidos: number
  totalChecklist: number
  checklistPercent: number
}

export const TRIP_STOP_TYPE_OPTIONS: ReadonlyArray<{ value: TripStopType; label: string }> = [
  { value: 'saida', label: 'Saída' },
  { value: 'abastecimento', label: 'Abastecimento' },
  { value: 'descanso', label: 'Descanso / Café' },
  { value: 'ponto_turistico', label: 'Mirante / Ponto turístico' },
  { value: 'pedagio', label: 'Pedágio / Balsa' },
  { value: 'hospedagem', label: 'Hospedagem' },
  { value: 'parada', label: 'Outra parada' },
  { value: 'chegada', label: 'Chegada' },
]

export const TRIP_CHECKLIST_CATEGORY_OPTIONS: ReadonlyArray<{
  value: TripChecklistCategory
  label: string
}> = [
  { value: 'moto_veiculo', label: 'Veículo' },
  { value: 'documentos', label: 'Documentos' },
  { value: 'seguranca', label: 'Segurança' },
  { value: 'bagagem', label: 'Bagagem' },
  { value: 'geral', label: 'Geral' },
]

export const TRIP_EXPENSE_CATEGORY_OPTIONS: ReadonlyArray<{
  value: TripExpenseCategory
  label: string
}> = [
  { value: 'pedagio', label: 'Pedágio' },
  { value: 'hospedagem', label: 'Hospedagem' },
  { value: 'alimentacao', label: 'Alimentação' },
  { value: 'passeio', label: 'Passeio / Ingresso' },
  { value: 'manutencao', label: 'Manutenção / Emergência' },
  { value: 'outros', label: 'Outros' },
]

export function getTripStatusLabel(status: string): string {
  switch (status) {
    case 'em_andamento':
      return 'Em andamento'
    case 'concluida':
      return 'Concluída'
    default:
      return 'Planejada'
  }
}

export function getStopTypeLabel(tipo: string): string {
  return TRIP_STOP_TYPE_OPTIONS.find((opt) => opt.value === tipo)?.label ?? 'Parada'
}

export function getChecklistCategoryLabel(categoria: string): string {
  return (
    TRIP_CHECKLIST_CATEGORY_OPTIONS.find((opt) => opt.value === categoria)?.label ?? 'Geral'
  )
}

export function getExpenseCategoryLabel(categoria: string): string {
  return (
    TRIP_EXPENSE_CATEGORY_OPTIONS.find((opt) => opt.value === categoria)?.label ?? 'Outros'
  )
}

export function getDefaultChecklistPreset(vehicleType: string): DefaultChecklistPresetItem[] {
  if (vehicleType === 'carro') {
    return [
      { categoria: 'moto_veiculo', titulo: 'Calibrar os 4 pneus + estepe', ordem: 1 },
      { categoria: 'moto_veiculo', titulo: 'Conferir óleo, água e palhetas', ordem: 2 },
      { categoria: 'documentos', titulo: 'CNH, CRLV digital e seguro em dia', ordem: 3 },
      { categoria: 'seguranca', titulo: 'Triângulo, macaco, chave de roda e lanterna', ordem: 4 },
      { categoria: 'bagagem', titulo: 'Carregador veicular, cabo e suporte de celular', ordem: 5 },
      { categoria: 'geral', titulo: 'Mapas offline e reserva de emergência', ordem: 6 },
    ]
  }

  return [
    { categoria: 'moto_veiculo', titulo: 'Calibrar pneus a frio (diant./tras.)', ordem: 1 },
    { categoria: 'moto_veiculo', titulo: 'Lubrificar/esticar corrente e conferir óleo', ordem: 2 },
    { categoria: 'documentos', titulo: 'CNH, CRLV digital e seguro/assistência', ordem: 3 },
    { categoria: 'seguranca', titulo: 'Kit reparo de pneu, mini compressor e capa de chuva', ordem: 4 },
    { categoria: 'seguranca', titulo: 'Jaqueta, luvas, bota e capacete revisados', ordem: 5 },
    { categoria: 'bagagem', titulo: 'Baús/alforges travados, powerbank e cabos', ordem: 6 },
  ]
}

export function groupStopsByDay(stops: readonly TripStopRecord[]): GroupedDayStops[] {
  const byDay = new Map<number, TripStopRecord[]>()
  const sorted = stops.slice().sort((a, b) => {
    const dayDiff = (a.dia_numero || 1) - (b.dia_numero || 1)
    if (dayDiff !== 0) {
      return dayDiff
    }
    const orderDiff = a.ordem - b.ordem
    if (orderDiff !== 0) {
      return orderDiff
    }
    return a.created_at.localeCompare(b.created_at)
  })

  for (const stop of sorted) {
    const day = stop.dia_numero >= 1 ? stop.dia_numero : 1
    const group = byDay.get(day)
    if (group) {
      group.push(stop)
    } else {
      byDay.set(day, [stop])
    }
  }

  return Array.from(byDay.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayNumber, groupStops]) => ({ dayNumber, stops: groupStops }))
}

function formatStopCoords(
  stop: Pick<TripStopRecord, 'latitude' | 'longitude'>,
): string | null {
  if (
    typeof stop.latitude === 'number' &&
    Number.isFinite(stop.latitude) &&
    typeof stop.longitude === 'number' &&
    Number.isFinite(stop.longitude)
  ) {
    return `${stop.latitude},${stop.longitude}`
  }
  return null
}

function formatStopForMapsRoute(
  stop: Pick<TripStopRecord, 'titulo' | 'local_busca' | 'latitude' | 'longitude'>,
): string {
  return formatStopCoords(stop) ?? (stop.local_busca?.trim() || stop.titulo.trim())
}

export function buildGoogleMapsRouteUrl(
  trip: Pick<TripRecord, 'origem' | 'destino'>,
  stops: readonly TripStopRecord[],
): string | null {
  const ordered = groupStopsByDay(stops).flatMap((g) => g.stops)
  const stopTargets = ordered
    .map((s) => formatStopForMapsRoute(s))
    .filter((target) => target.length > 0)

  const firstStopCoords = ordered.length > 0 ? formatStopCoords(ordered[0]!) : null
  const lastStopCoords = ordered.length > 0 ? formatStopCoords(ordered[ordered.length - 1]!) : null

  const origin = firstStopCoords || trip.origem?.trim() || stopTargets[0] || ''
  const destination =
    lastStopCoords || trip.destino?.trim() || stopTargets[stopTargets.length - 1] || ''

  if (!origin || !destination) {
    return null
  }

  const seenWaypoints = new Set<string>([origin.toLowerCase(), destination.toLowerCase()])
  const waypoints: string[] = []
  for (const target of stopTargets) {
    const key = target.toLowerCase()
    if (seenWaypoints.has(key)) {
      continue
    }
    seenWaypoints.add(key)
    waypoints.push(target)
    if (waypoints.length >= 9) {
      break
    }
  }

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  })

  if (waypoints.length > 0) {
    params.set('waypoints', waypoints.join('|'))
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`
}

function getEffectiveStopStatus(
  stop: Pick<TripStopRecord, 'status_parada' | 'checkin_em'>,
): 'pendente' | 'concluida' | 'pulada' | 'substituida' {
  const raw = stop.status_parada?.trim().toLowerCase() ?? ''
  if (raw === 'pulada' || raw === 'substituida') {
    return raw
  }
  if (raw === 'concluida' || stop.checkin_em) {
    return 'concluida'
  }
  return 'pendente'
}

export interface RemainingDayRouteInfo {
  url: string
  isRemainingOnly: boolean
  pendingCount: number
}

export function buildGoogleMapsDayRouteUrl(
  dayStops: readonly TripStopRecord[],
  options?: { remainingOnly?: boolean },
): string | null {
  const ordered = groupStopsByDay(dayStops)
    .flatMap((g) => g.stops)
    .filter((s) => {
      const st = getEffectiveStopStatus(s)
      return st !== 'pulada' && st !== 'substituida'
    })

  let targetStops = ordered
  if (options?.remainingOnly) {
    let lastCompletedIdx = -1
    ordered.forEach((s, idx) => {
      if (getEffectiveStopStatus(s) === 'concluida') {
        lastCompletedIdx = idx
      }
    })
    const pendingAfter =
      lastCompletedIdx >= 0 ? ordered.slice(lastCompletedIdx + 1) : ordered
    if (lastCompletedIdx >= 0 && pendingAfter.length > 0) {
      targetStops = [ordered[lastCompletedIdx]!, ...pendingAfter]
    }
  }

  const rawTargets = targetStops
    .map((s) => formatStopForMapsRoute(s))
    .filter((target) => target.length > 0)

  const distinctSequential: string[] = []
  for (const target of rawTargets) {
    const prev = distinctSequential[distinctSequential.length - 1]
    if (prev && prev.toLowerCase() === target.toLowerCase()) {
      continue
    }
    distinctSequential.push(target)
  }

  if (distinctSequential.length === 1 && options?.remainingOnly) {
    const params = new URLSearchParams({
      api: '1',
      destination: distinctSequential[0]!,
      travelmode: 'driving',
    })
    return `https://www.google.com/maps/dir/?${params.toString()}`
  }

  if (distinctSequential.length < 2) {
    return null
  }

  const origin = distinctSequential[0]!
  const destination = distinctSequential[distinctSequential.length - 1]!
  const seenWaypoints = new Set<string>([origin.toLowerCase(), destination.toLowerCase()])
  const waypoints: string[] = []

  for (const target of distinctSequential.slice(1, -1)) {
    const key = target.toLowerCase()
    if (seenWaypoints.has(key)) {
      continue
    }
    seenWaypoints.add(key)
    waypoints.push(target)
    if (waypoints.length >= 9) {
      break
    }
  }

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  })

  if (waypoints.length > 0) {
    params.set('waypoints', waypoints.join('|'))
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`
}

export function buildRemainingDayRouteInfo(
  dayStops: readonly TripStopRecord[],
): RemainingDayRouteInfo | null {
  const activeStops = groupStopsByDay(dayStops)
    .flatMap((g) => g.stops)
    .filter((s) => {
      const st = getEffectiveStopStatus(s)
      return st !== 'pulada' && st !== 'substituida'
    })
  const completedCount = activeStops.filter((s) => getEffectiveStopStatus(s) === 'concluida').length
  const pendingCount = activeStops.filter((s) => getEffectiveStopStatus(s) === 'pendente').length
  const isRemainingOnly = completedCount > 0 && pendingCount > 0
  const url = buildGoogleMapsDayRouteUrl(activeStops, { remainingOnly: isRemainingOnly })
  if (!url) {
    return null
  }
  return { url, isRemainingOnly, pendingCount }
}

export function buildStopNavigationLinks(
  stop: Pick<TripStopRecord, 'titulo' | 'local_busca' | 'latitude' | 'longitude'>,
): { googleMapsUrl: string; wazeUrl: string } {
  const hasCoords =
    typeof stop.latitude === 'number' &&
    Number.isFinite(stop.latitude) &&
    typeof stop.longitude === 'number' &&
    Number.isFinite(stop.longitude)

  if (hasCoords) {
    const ll = `${stop.latitude},${stop.longitude}`
    return {
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ll)}&travelmode=driving&dir_action=navigate`,
      wazeUrl: `https://waze.com/ul?ll=${encodeURIComponent(ll)}&navigate=yes`,
    }
  }

  const query = (stop.local_busca?.trim() || stop.titulo.trim())
  return {
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}&travelmode=driving&dir_action=navigate`,
    wazeUrl: `https://waze.com/ul?q=${encodeURIComponent(query)}&navigate=yes`,
  }
}

export function buildNextStopNavigation(
  trip: Pick<TripRecord, 'origem' | 'destino'>,
  stops: readonly TripStopRecord[],
): TripNextNavigationTarget | null {
  const ordered = groupStopsByDay(stops).flatMap((g) => g.stops)
  const pendingNonStart = ordered.filter(
    (s) => getEffectiveStopStatus(s) === 'pendente' && s.tipo !== 'saida',
  )
  const nextStop = pendingNonStart[0] ?? null

  if (nextStop) {
    const hasCoords =
      typeof nextStop.latitude === 'number' &&
      Number.isFinite(nextStop.latitude) &&
      typeof nextStop.longitude === 'number' &&
      Number.isFinite(nextStop.longitude)
    const hasText = Boolean(nextStop.local_busca?.trim() || nextStop.titulo.trim())

    if (hasCoords || hasText) {
      const { googleMapsUrl, wazeUrl } = buildStopNavigationLinks(nextStop)
      const destinoNorm = (trip.destino?.trim() ?? '').toLowerCase()
      const stopTitleNorm = nextStop.titulo.trim().toLowerCase()
      const stopQueryNorm = (nextStop.local_busca?.trim() || nextStop.titulo.trim()).toLowerCase()
      const matchesDestino =
        destinoNorm.length > 0 && (stopTitleNorm === destinoNorm || stopQueryNorm === destinoNorm)
      const isFinalDestination =
        nextStop.tipo === 'chegada' || (matchesDestino && pendingNonStart.length === 1)

      return {
        googleMapsUrl,
        wazeUrl,
        targetLabel: nextStop.titulo.trim() || trip.destino?.trim() || 'Próxima parada',
        isIntermediateStop: !isFinalDestination,
        activeDayNumber: nextStop.dia_numero || 1,
      }
    }
  }

  const lastStopText = ordered
    .map((s) => s.local_busca?.trim() || s.titulo.trim())
    .filter((text) => text.length > 0)
    .pop()

  const fallbackDest = trip.destino?.trim() || lastStopText || ''
  if (!fallbackDest) {
    return null
  }

  return {
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fallbackDest)}&travelmode=driving&dir_action=navigate`,
    wazeUrl: `https://waze.com/ul?q=${encodeURIComponent(fallbackDest)}&navigate=yes`,
    targetLabel: trip.destino?.trim() || fallbackDest,
    isIntermediateStop: false,
    activeDayNumber: null,
  }
}

export function buildWazeTripNavigation(
  trip: Pick<TripRecord, 'origem' | 'destino'>,
  stops: readonly TripStopRecord[],
): WazeTripNavigationTarget | null {
  const nextNav = buildNextStopNavigation(trip, stops)
  if (!nextNav) {
    return null
  }
  return {
    url: nextNav.wazeUrl,
    targetLabel: nextNav.targetLabel,
    isIntermediateStop: nextNav.isIntermediateStop,
  }
}

export function buildPrimaryGoogleMapsRoute(
  trip: Pick<TripRecord, 'origem' | 'destino'>,
  stops: readonly TripStopRecord[],
): PrimaryMapsRouteTarget | null {
  const grouped = groupStopsByDay(stops)

  if (grouped.length > 1) {
    const activeDayNum = buildNextStopNavigation(trip, stops)?.activeDayNumber ?? grouped[0]!.dayNumber
    const activeGroup = grouped.find((g) => g.dayNumber === activeDayNum) ?? grouped[0]!
    const dayRouteInfo = buildRemainingDayRouteInfo(activeGroup.stops)
    if (dayRouteInfo) {
      return {
        url: dayRouteInfo.url,
        label: dayRouteInfo.isRemainingOnly
          ? `Rota Restante · Dia ${activeGroup.dayNumber} (Maps)`
          : `Rota completa · Dia ${activeGroup.dayNumber} (Maps)`,
        isDayRoute: true,
        dayNumber: activeGroup.dayNumber,
      }
    }
  }

  const fullUrl = buildGoogleMapsRouteUrl(trip, stops)
  if (!fullUrl) {
    return null
  }

  return {
    url: fullUrl,
    label: 'Rota completa no Google Maps',
    isDayRoute: false,
    dayNumber: null,
  }
}

export function analyzeRoadbookAutonomy(
  stops: readonly TripStopRecord[],
  safeAutonomyKm: number | null,
): RoadbookAutonomyAlert[] {
  if (!safeAutonomyKm || !Number.isFinite(safeAutonomyKm) || safeAutonomyKm <= 0) {
    return []
  }

  const ordered = groupStopsByDay(stops).flatMap((g) => g.stops)
  const alerts: RoadbookAutonomyAlert[] = []
  let lastFuelKm = 0

  for (const stop of ordered) {
    const km = stop.km_previsto
    if (km === null || km === undefined || !Number.isFinite(km)) {
      continue
    }

    const gap = km - lastFuelKm
    if (gap > safeAutonomyKm) {
      alerts.push({
        stopId: stop.id,
        stopTitle: stop.titulo,
        kmPrevisto: km,
        gapKm: gap,
        safeAutonomyKm: Math.round(safeAutonomyKm),
      })
    }

    if (stop.tipo === 'abastecimento' || stop.tipo === 'saida') {
      lastFuelKm = km
    }
  }

  return alerts
}

export function calculateTripMetrics(
  trip: Pick<TripRecord, 'odo_inicio' | 'odo_fim' | 'km_estimado'>,
  linkedEntries: readonly FuelEntryRecord[],
  stops: readonly TripStopRecord[],
  checklistItems: readonly TripChecklistRecord[],
  expenses: readonly TripExpenseRecord[] = [],
): TripSummaryMetrics {
  let totalLitros = 0
  let totalGasto = 0
  const odoValues: number[] = []

  if (trip.odo_inicio !== null && trip.odo_inicio !== undefined) {
    odoValues.push(Number(trip.odo_inicio))
  }
  if (trip.odo_fim !== null && trip.odo_fim !== undefined) {
    odoValues.push(Number(trip.odo_fim))
  }

  for (const entry of linkedEntries) {
    if (entry.litros !== null && entry.litros !== undefined) {
      totalLitros += Number(entry.litros)
    }
    totalGasto += Number(entry.valor_pago ?? 0)
    if (entry.odo_km !== null && entry.odo_km !== undefined) {
      odoValues.push(Number(entry.odo_km))
    }
  }

  for (const stop of stops) {
    if (stop.checkin_odo_km !== null && stop.checkin_odo_km !== undefined) {
      odoValues.push(Number(stop.checkin_odo_km))
    }
  }

  const gastosPorCategoria: Record<TripExpenseCategory, number> = {
    pedagio: 0,
    hospedagem: 0,
    alimentacao: 0,
    manutencao: 0,
    passeio: 0,
    outros: 0,
  }

  let totalGastosExtras = 0
  for (const exp of expenses) {
    const val = Number(exp.valor ?? 0)
    totalGastosExtras += val
    const cat = exp.categoria as TripExpenseCategory
    if (cat in gastosPorCategoria) {
      gastosPorCategoria[cat] += val
    } else {
      gastosPorCategoria.outros += val
    }
  }

  const totalGastoGeral = totalGasto + totalGastosExtras

  let distanciaKm: number | null = null
  if (
    trip.odo_inicio !== null &&
    trip.odo_inicio !== undefined &&
    trip.odo_fim !== null &&
    trip.odo_fim !== undefined &&
    trip.odo_fim >= trip.odo_inicio
  ) {
    distanciaKm = trip.odo_fim - trip.odo_inicio
  } else if (odoValues.length >= 2) {
    const minOdo = Math.min(...odoValues)
    const maxOdo = Math.max(...odoValues)
    if (maxOdo > minOdo) {
      distanciaKm = maxOdo - minOdo
    }
  }

  const precoMedioLitro = totalLitros > 0 ? totalGasto / totalLitros : null
  const mediaKmPorL =
    distanciaKm !== null && distanciaKm > 0 && totalLitros > 0 ? distanciaKm / totalLitros : null
  const custoPorKm =
    distanciaKm !== null && distanciaKm > 0 && totalGasto > 0 ? totalGasto / distanciaKm : null
  const custoGeralPorKm =
    distanciaKm !== null && distanciaKm > 0 && totalGastoGeral > 0
      ? totalGastoGeral / distanciaKm
      : null

  const totalParadas = stops.length
  const paradasConcluidas = stops.filter((s) => Boolean(s.checkin_em)).length
  const totalChecklist = checklistItems.length
  const checklistConcluidos = checklistItems.filter((c) => c.concluido).length
  const checklistPercent =
    totalChecklist > 0 ? Math.round((checklistConcluidos / totalChecklist) * 100) : 0

  return {
    totalAbastecimentos: linkedEntries.length,
    totalLitros,
    totalGasto,
    totalGastosExtras,
    totalGastoGeral,
    gastosPorCategoria,
    precoMedioLitro,
    distanciaKm,
    mediaKmPorL,
    custoPorKm,
    custoGeralPorKm,
    paradasConcluidas,
    totalParadas,
    checklistConcluidos,
    totalChecklist,
    checklistPercent,
  }
}

export function buildTripShareText(
  trip: Pick<TripRecord, 'titulo' | 'origem' | 'destino' | 'km_estimado'> & {
    status?: string | null
    data_prevista_inicio?: string | null
    data_prevista_fim?: string | null
    data_inicio?: string | null
    data_fim?: string | null
  },
  vehicleLabel: string,
  metrics: TripSummaryMetrics,
  stops: readonly TripStopRecord[],
): string {
  const fmtMoney = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
  const distLabel =
    metrics.distanciaKm !== null
      ? `${metrics.distanciaKm.toLocaleString('pt-BR')} km`
      : trip.km_estimado
        ? `~${trip.km_estimado.toLocaleString('pt-BR')} km`
        : '—'
  const avgLabel =
    metrics.mediaKmPorL !== null ? `${metrics.mediaKmPorL.toFixed(2).replace('.', ',')} km/L` : '—'

  const dateSummary = getTripDateRangeSummary(
    {
      status: trip.status ?? 'planejada',
      data_prevista_inicio: trip.data_prevista_inicio ?? null,
      data_prevista_fim: trip.data_prevista_fim ?? null,
      data_inicio: trip.data_inicio ?? null,
      data_fim: trip.data_fim ?? null,
    },
    stops,
  )

  const lines = [
    `🗺️ *${trip.titulo}* (${vehicleLabel})`,
    dateSummary.rangeLabel ? `📅 Período: ${dateSummary.rangeLabel}` : null,
    trip.origem || trip.destino
      ? `📍 Rota: ${trip.origem || 'Origem'} → ${trip.destino || 'Destino'}`
      : null,
    `🛣️ Distância: ${distLabel}`,
    `⛽ Combustível: ${fmtMoney(metrics.totalGasto)} (${metrics.totalLitros.toFixed(1).replace('.', ',')} L · média ${avgLabel})`,
    metrics.totalGastosExtras > 0 ? `🧾 Outros gastos: ${fmtMoney(metrics.totalGastosExtras)}` : null,
    `💰 Total da viagem: ${fmtMoney(metrics.totalGastoGeral)}`,
    stops.length > 0
      ? `✅ Paradas: ${metrics.paradasConcluidas}/${metrics.totalParadas} concluídas`
      : null,
  ].filter((line): line is string => Boolean(line))

  return lines.join('\n')
}
