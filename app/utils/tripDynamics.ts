import type { FuelEntryRecord } from './fuelCalculations'
import {
  extractIsoDate,
  groupStopsByDay,
  resolveTripDayDateIso,
  type TripRecord,
  type TripStopRecord,
} from './tripHelpers'

export type TripStopBinding =
  | 'pernoite'
  | 'compromisso'
  | 'obrigatorio'
  | 'autonomia'
  | 'opcional'

export type TripStopStatus = 'pendente' | 'concluida' | 'pulada' | 'substituida'

export type TripTerrainProfile = 'duplicada' | 'simples' | 'serra' | 'terra'

export type FuelStopUrgency = 'critico' | 'recomendado' | 'folga'

export const TRIP_TERRAIN_SPEED_KMH: Readonly<Record<TripTerrainProfile, number>> = {
  duplicada: 95,
  simples: 80,
  serra: 45,
  terra: 35,
}

export const RAIN_SPEED_MULTIPLIER = 0.8

export const TRIP_STOP_BINDING_OPTIONS: ReadonlyArray<{
  value: TripStopBinding
  label: string
  shortLabel: string
  description: string
}> = [
  {
    value: 'pernoite',
    label: 'Pernoite (Âncora)',
    shortLabel: 'Pernoite',
    description: 'Dormida planejada. Mudar exige confirmação e impacta o dia seguinte.',
  },
  {
    value: 'compromisso',
    label: 'Compromisso com horário',
    shortLabel: 'Compromisso',
    description: 'Horário-limite rígido (revisão, balsa, check-in agendado).',
  },
  {
    value: 'obrigatorio',
    label: 'Passagem obrigatória',
    shortLabel: 'Obrigatório',
    description: 'Nunca é pulado automaticamente ao recalcular o trajeto.',
  },
  {
    value: 'autonomia',
    label: 'Abastecimento (por autonomia)',
    shortLabel: 'Autonomia',
    description: 'Calculado conforme o tanque real — pode virar crítico ou folga.',
  },
  {
    value: 'opcional',
    label: 'Opcional / Turística',
    shortLabel: 'Opcional',
    description: 'Primeira sugestão para pular se houver atraso ou chuva.',
  },
]

export const TRIP_TERRAIN_PROFILE_OPTIONS: ReadonlyArray<{
  value: TripTerrainProfile
  label: string
  speedKmh: number
}> = [
  { value: 'duplicada', label: 'Rodovia duplicada', speedKmh: 95 },
  { value: 'simples', label: 'Rodovia simples', speedKmh: 80 },
  { value: 'serra', label: 'Serra / Curvas', speedKmh: 45 },
  { value: 'terra', label: 'Terra / Cascalho', speedKmh: 35 },
]

const VALID_BINDINGS = new Set<string>(TRIP_STOP_BINDING_OPTIONS.map((o) => o.value))
const VALID_STATUSES = new Set<string>(['pendente', 'concluida', 'pulada', 'substituida'])
const VALID_TERRAINS = new Set<string>(TRIP_TERRAIN_PROFILE_OPTIONS.map((o) => o.value))

const DEFAULT_STOP_DURATION_MIN: Record<string, number> = {
  saida: 0,
  chegada: 0,
  hospedagem: 0,
  abastecimento: 15,
  descanso: 35,
  ponto_turistico: 20,
  pedagio: 5,
  parada: 15,
}

export function resolveStopBinding(
  stop: Pick<TripStopRecord, 'tipo' | 'tipo_vinculo' | 'compromisso_ate'>,
): TripStopBinding {
  const raw = stop.tipo_vinculo?.trim().toLowerCase() ?? ''
  if (VALID_BINDINGS.has(raw)) {
    return raw as TripStopBinding
  }
  if (stop.compromisso_ate?.trim()) {
    return 'compromisso'
  }
  switch (stop.tipo) {
    case 'hospedagem':
      return 'pernoite'
    case 'abastecimento':
      return 'autonomia'
    case 'saida':
    case 'chegada':
    case 'pedagio':
      return 'obrigatorio'
    default:
      return 'opcional'
  }
}

export function getStopBindingMeta(binding: TripStopBinding) {
  return (
    TRIP_STOP_BINDING_OPTIONS.find((opt) => opt.value === binding) ??
    TRIP_STOP_BINDING_OPTIONS[4]!
  )
}

export function isProtectedStopBinding(binding: TripStopBinding): boolean {
  return binding === 'pernoite' || binding === 'compromisso' || binding === 'obrigatorio'
}

export function resolveStopStatus(
  stop: Pick<TripStopRecord, 'status_parada' | 'checkin_em'>,
): TripStopStatus {
  const raw = stop.status_parada?.trim().toLowerCase() ?? ''
  if (VALID_STATUSES.has(raw)) {
    if (raw === 'pendente' && stop.checkin_em) {
      return 'concluida'
    }
    return raw as TripStopStatus
  }
  return stop.checkin_em ? 'concluida' : 'pendente'
}

export function resolveStopDurationMin(
  stop: Pick<TripStopRecord, 'tipo' | 'tempo_parada_min' | 'horario_previsto' | 'observacoes'>,
): number {
  if (
    typeof stop.tempo_parada_min === 'number' &&
    Number.isFinite(stop.tempo_parada_min) &&
    stop.tempo_parada_min >= 0
  ) {
    return Math.round(stop.tempo_parada_min)
  }
  const obsNorm = `${stop.horario_previsto ?? ''} ${stop.observacoes ?? ''}`.toLowerCase()
  if (obsNorm.includes('almoço') || obsNorm.includes('almoco')) {
    return 50
  }
  return DEFAULT_STOP_DURATION_MIN[stop.tipo] ?? 15
}

export function resolveStopTerrainProfile(
  stop: Pick<TripStopRecord, 'perfil_terreno'>,
): TripTerrainProfile | null {
  const raw = stop.perfil_terreno?.trim().toLowerCase() ?? ''
  return VALID_TERRAINS.has(raw) ? (raw as TripTerrainProfile) : null
}

// ---------- Fuso horário oficial (IANA via Intl) ----------

const UF_UTC_MINUS_4_REGEX = /(?:^|[\s,\-\/(])(MS|MT|RO|RR|AM)(?:$|[\s,\-\/)])/i
const UF_UTC_MINUS_5_REGEX = /(?:^|[\s,\-\/(])(AC)(?:$|[\s,\-\/)])/i
const UF_UTC_MINUS_3_REGEX =
  /(?:^|[\s,\-\/(])(PR|SP|SC|RS|RJ|MG|ES|GO|DF|BA|SE|AL|PE|PB|RN|CE|PI|MA|TO|PA|AP)(?:$|[\s,\-\/)])/i

export function inferBrazilTimezoneIana(
  addressOrText: string | null | undefined,
  longitude?: number | null,
): string {
  const text = (addressOrText ?? '').trim()
  if (text) {
    if (UF_UTC_MINUS_5_REGEX.test(text) || /\bacre\b/i.test(text)) {
      return 'America/Rio_Branco'
    }
    if (
      UF_UTC_MINUS_4_REGEX.test(text) ||
      /campo grande|mato grosso do sul|santa rita do pardo|cuiab[aá]|mato grosso|porto velho|manaus/i.test(
        text,
      )
    ) {
      return 'America/Campo_Grande'
    }
    if (
      UF_UTC_MINUS_3_REGEX.test(text) ||
      /maring[aá]|curitiba|ponta grossa|presidente epit[aá]cio|s[aã]o paulo|paran[aá]/i.test(text)
    ) {
      return 'America/Sao_Paulo'
    }
  }

  if (typeof longitude === 'number' && Number.isFinite(longitude)) {
    if (longitude <= -67.5) {
      return 'America/Rio_Branco'
    }
    if (longitude <= -53.2) {
      return 'America/Campo_Grande'
    }
  }

  return 'America/Sao_Paulo'
}

export function resolveStopTimezoneIana(
  stop: Pick<TripStopRecord, 'fuso_iana' | 'local_busca' | 'titulo' | 'longitude'>,
): string {
  const explicit = stop.fuso_iana?.trim()
  if (explicit) {
    try {
      Intl.DateTimeFormat('pt-BR', { timeZone: explicit })
      return explicit
    } catch {
      // Cai na inferência por UF/longitude
    }
  }
  return inferBrazilTimezoneIana(
    `${stop.local_busca ?? ''} ${stop.titulo ?? ''}`,
    stop.longitude,
  )
}

export function getTimezoneShortLabel(iana: string): string {
  switch (iana) {
    case 'America/Campo_Grande':
    case 'America/Cuiaba':
      return 'MS/MT'
    case 'America/Manaus':
      return 'AM'
    case 'America/Porto_Velho':
      return 'RO'
    case 'America/Boa_Vista':
      return 'RR'
    case 'America/Rio_Branco':
      return 'AC'
    default:
      return 'BRT'
  }
}

export function getTimezoneOffsetMinutes(iana: string, referenceDate: Date): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: iana,
      timeZoneName: 'shortOffset',
    })
    const tzPart =
      formatter.formatToParts(referenceDate).find((p) => p.type === 'timeZoneName')?.value ?? ''
    const match = /(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?/i.exec(tzPart)
    if (!match) {
      if (/^GMT$|^UTC$/i.test(tzPart.trim())) {
        return 0
      }
      return -180
    }
    const sign = match[1] === '-' ? -1 : 1
    const hours = Number(match[2] ?? 0)
    const minutes = Number(match[3] ?? 0)
    return sign * (hours * 60 + minutes)
  } catch {
    return iana === 'America/Campo_Grande' ? -240 : -180
  }
}

export function parseClockTime(raw: string | null | undefined): { hour: number; minute: number } | null {
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const match = /(\d{1,2})[h:](\d{2})/i.exec(raw.trim())
  if (!match) {
    return null
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null
  }
  return { hour, minute }
}

export function extractClockTimeFromText(raw: string | null | undefined): string | null {
  const parsed = parseClockTime(raw)
  if (!parsed) {
    return null
  }
  return `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`
}

export function extractClosingTimeFromText(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const rangeMatch = /(\d{1,2})[h:](\d{2})\s*[–\-a]\s*(\d{1,2})[h:](\d{2})/i.exec(raw)
  if (rangeMatch) {
    const h = Number(rangeMatch[3])
    const m = Number(rangeMatch[4])
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }
  const hourRangeMatch = /(\d{1,2})h\s*[–\-a]\s*(\d{1,2})h/i.exec(raw)
  if (hourRangeMatch) {
    const h = Number(hourRangeMatch[2])
    if (h >= 0 && h <= 23) {
      return `${String(h).padStart(2, '0')}:00`
    }
  }
  return null
}

export function buildZonedDateMs(isoDate: string, hhmm: string, iana: string): number | null {
  const normalizedDate = extractIsoDate(isoDate)
  const parsedTime = parseClockTime(hhmm)
  if (!normalizedDate || !parsedTime) {
    return null
  }
  const [y, m, d] = normalizedDate.split('-').map(Number)
  if (!y || !m || !d) {
    return null
  }
  const approxUtcMs = Date.UTC(y, m - 1, d, parsedTime.hour, parsedTime.minute, 0, 0)
  const offsetMin = getTimezoneOffsetMinutes(iana, new Date(approxUtcMs))
  const exactUtcMs = approxUtcMs - offsetMin * 60_000
  // Ajusta caso a virada de fuso/DST altere o offset no instante exato
  const refinedOffsetMin = getTimezoneOffsetMinutes(iana, new Date(exactUtcMs))
  return approxUtcMs - refinedOffsetMin * 60_000
}

export function formatTimeInTimezone(epochMs: number | null | undefined, iana: string): string | null {
  if (epochMs === null || epochMs === undefined || !Number.isFinite(epochMs)) {
    return null
  }
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: iana,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(epochMs))
  } catch {
    return null
  }
}

export function getMinutesOfDayInTimezone(epochMs: number, iana: string): number | null {
  const formatted = formatTimeInTimezone(epochMs, iana)
  const parsed = parseClockTime(formatted)
  if (!parsed) {
    return null
  }
  return parsed.hour * 60 + parsed.minute
}

// ---------- Geometria e Astronomia (100% offline) ----------

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

function norm360(deg: number): number {
  const mod = deg % 360
  return mod < 0 ? mod + 360 : mod
}

function norm24(hours: number): number {
  const mod = hours % 24
  return mod < 0 ? mod + 24 : mod
}

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371
  const dLat = degToRad(lat2 - lat1)
  const dLng = degToRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(degToRad(lat1)) *
      Math.cos(degToRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Number((R * c).toFixed(2))
}

/**
 * Calcula o pôr do sol (epoch UTC ms) usando as equações solares padrão (NOAA, zênite 90.833°).
 * Funciona 100% offline sem precisar de API externa.
 */
export function calculateSunsetEpochMs(
  isoDate: string | null | undefined,
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): number | null {
  const normalizedDate = extractIsoDate(isoDate)
  if (
    !normalizedDate ||
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude)
  ) {
    return null
  }
  const [year, month, day] = normalizedDate.split('-').map(Number)
  if (!year || !month || !day) {
    return null
  }

  const startOfYear = Date.UTC(year, 0, 0)
  const currentDay = Date.UTC(year, month - 1, day)
  const dayOfYear = Math.floor((currentDay - startOfYear) / 86_400_000)

  const lngHour = longitude / 15
  const t = dayOfYear + (18 - lngHour) / 24
  const meanAnomaly = 0.9856 * t - 3.289
  const trueLng = norm360(
    meanAnomaly +
      1.916 * Math.sin(degToRad(meanAnomaly)) +
      0.02 * Math.sin(degToRad(2 * meanAnomaly)) +
      282.634,
  )

  let rightAscension = norm360(radToDeg(Math.atan(0.91764 * Math.tan(degToRad(trueLng)))))
  const lQuadrant = Math.floor(trueLng / 90) * 90
  const raQuadrant = Math.floor(rightAscension / 90) * 90
  rightAscension = (rightAscension + (lQuadrant - raQuadrant)) / 15

  const sinDec = 0.39782 * Math.sin(degToRad(trueLng))
  const cosDec = Math.cos(Math.asin(sinDec))
  const zenith = 90.833
  const cosH =
    (Math.cos(degToRad(zenith)) - sinDec * Math.sin(degToRad(latitude))) /
    (cosDec * Math.cos(degToRad(latitude)))

  if (cosH < -1 || cosH > 1) {
    return null
  }

  const hourAngle = radToDeg(Math.acos(cosH)) / 15
  const localMeanTime = hourAngle + rightAscension - 0.06571 * t - 6.622
  let utcHours = norm24(localMeanTime - lngHour)

  if (longitude < 0 && utcHours < 6) {
    utcHours += 24
  } else if (longitude > 0 && utcHours > 18) {
    utcHours -= 24
  }

  return currentDay + Math.round(utcHours * 3_600_000)
}

// ---------- ETA Dinâmico ----------

export interface DynamicStopEta {
  stopId: string
  dayNumber: number
  status: TripStopStatus
  binding: TripStopBinding
  timezoneIana: string
  timezoneShortLabel: string
  timezoneDiffMinutesFromPrev: number
  legKm: number
  effectiveSpeedKmh: number
  travelMinutes: number
  stayMinutes: number
  plannedArrivalMs: number | null
  estimatedArrivalMs: number | null
  plannedLocalTime: string | null
  estimatedLocalTime: string | null
  delayMinutes: number | null
  sunsetEpochMs: number | null
  sunsetLocalTime: string | null
  arrivesAfterSunset: boolean
  closingTimeLocal: string | null
  missesClosingWindow: boolean
  deadlineTimeLocal: string | null
  missesHardDeadline: boolean
  isSimulatedSkipped: boolean
}

export interface DynamicDaySummary {
  dayNumber: number
  dateIso: string | null
  startLocalTime: string | null
  endEstimatedLocalTime: string | null
  endTimezoneShortLabel: string
  totalKm: number
  delayMinutes: number | null
  hasAfterSunsetAlert: boolean
  hasClosingAlert: boolean
  hasDeadlineAlert: boolean
}

export interface TripDynamicTimelineResult {
  byStopId: Record<string, DynamicStopEta>
  byDayNumber: Record<number, DynamicDaySummary>
  rainMode: boolean
  baseSpeedKmh: number
}

export interface ComputeTripDynamicTimelineParams {
  trip: Pick<
    TripRecord,
    | 'data_prevista_inicio'
    | 'data_inicio'
    | 'velocidade_media_kmh'
    | 'hora_saida_padrao'
    | 'evitar_noite'
    | 'modo_chuva'
  >
  stops: readonly TripStopRecord[]
  nowMs?: number
  rainModeOverride?: boolean
  extraDelayMin?: number
  skippedStopIdsOverride?: readonly string[]
}

function estimateLegKm(
  prev: TripStopRecord,
  curr: TripStopRecord,
): number {
  if (
    prev.km_previsto !== null &&
    prev.km_previsto !== undefined &&
    curr.km_previsto !== null &&
    curr.km_previsto !== undefined &&
    Number.isFinite(prev.km_previsto) &&
    Number.isFinite(curr.km_previsto) &&
    curr.km_previsto >= prev.km_previsto
  ) {
    return curr.km_previsto - prev.km_previsto
  }
  if (
    prev.latitude != null &&
    prev.longitude != null &&
    curr.latitude != null &&
    curr.longitude != null
  ) {
    // Fator rodoviário aproximado de 1,22x sobre linha reta
    return Number((calculateHaversineKm(prev.latitude, prev.longitude, curr.latitude, curr.longitude) * 1.22).toFixed(1))
  }
  return 0
}

export function computeTripDynamicTimeline(
  params: ComputeTripDynamicTimelineParams,
): TripDynamicTimelineResult {
  const { trip, stops } = params
  const nowMs = params.nowMs ?? Date.now()
  const rainMode = params.rainModeOverride ?? Boolean(trip.modo_chuva)
  const avoidNight = trip.evitar_noite !== false
  const baseSpeedKmh =
    typeof trip.velocidade_media_kmh === 'number' &&
    Number.isFinite(trip.velocidade_media_kmh) &&
    trip.velocidade_media_kmh >= 15
      ? trip.velocidade_media_kmh
      : 80
  const extraDelayMs = Math.max(0, Math.round(params.extraDelayMin ?? 0)) * 60_000
  const simulatedSkipSet = new Set(params.skippedStopIdsOverride ?? [])

  const byStopId: Record<string, DynamicStopEta> = {}
  const byDayNumber: Record<number, DynamicDaySummary> = {}

  const grouped = groupStopsByDay(stops)

  for (const group of grouped) {
    const dayDateIso = resolveTripDayDateIso(trip, group.dayNumber, group.stops)
    const firstStop = group.stops[0]
    if (!firstStop) {
      continue
    }

    const firstStopTz = resolveStopTimezoneIana(firstStop)
    const defaultStartTime =
      extractClockTimeFromText(firstStop.horario_previsto) ??
      extractClockTimeFromText(trip.hora_saida_padrao) ??
      '06:00'

    const basePlannedDepartureMs = dayDateIso
      ? buildZonedDateMs(dayDateIso, defaultStartTime, firstStopTz)
      : null

    let lastCheckedInIdx = -1
    group.stops.forEach((s, idx) => {
      if (resolveStopStatus(s) === 'concluida' && s.checkin_em) {
        lastCheckedInIdx = idx
      }
    })

    let plannedCursorMs: number | null = basePlannedDepartureMs
    let dynamicCursorMs: number | null =
      basePlannedDepartureMs !== null ? basePlannedDepartureMs + extraDelayMs : null
    let prevActiveStop: TripStopRecord | null = null
    let prevActiveTz: string | null = null
    let dayTotalKm = 0
    let lastActiveEstimatedMs: number | null = null
    let lastActiveTz = firstStopTz
    let maxDelayMin: number | null = null
    let hasAfterSunsetAlert = false
    let hasClosingAlert = false
    let hasDeadlineAlert = false

    for (let idx = 0; idx < group.stops.length; idx++) {
      const stop = group.stops[idx]!
      const status = resolveStopStatus(stop)
      const binding = resolveStopBinding(stop)
      const isSimulatedSkipped = simulatedSkipSet.has(stop.id)
      const isSkippedOrReplaced =
        isSimulatedSkipped || status === 'pulada' || status === 'substituida'
      const tz = resolveStopTimezoneIana(stop)
      const tzLabel = getTimezoneShortLabel(tz)
      const stayMinutes = isSkippedOrReplaced ? 0 : resolveStopDurationMin(stop)
      const terrain = resolveStopTerrainProfile(stop)
      const rawSpeedKmh = terrain ? TRIP_TERRAIN_SPEED_KMH[terrain] : baseSpeedKmh
      const effectiveSpeedKmh = Math.max(
        15,
        Math.round(rawSpeedKmh * (rainMode ? RAIN_SPEED_MULTIPLIER : 1)),
      )

      const closingTimeLocal =
        extractClockTimeFromText(stop.janela_fecha) ??
        extractClosingTimeFromText(stop.horario_previsto)
      const deadlineTimeLocal = extractClockTimeFromText(stop.compromisso_ate)

      let legKm = 0
      let travelMinutes = 0
      let plannedArrivalMs: number | null = null
      let estimatedArrivalMs: number | null = null
      let tzDiffMin = 0

      if (!prevActiveStop) {
        plannedArrivalMs = basePlannedDepartureMs
        if (status === 'concluida' && stop.checkin_em) {
          const checkinMs = Date.parse(stop.checkin_em)
          estimatedArrivalMs = Number.isFinite(checkinMs) ? checkinMs : plannedArrivalMs
        } else {
          estimatedArrivalMs =
            basePlannedDepartureMs !== null ? basePlannedDepartureMs + extraDelayMs : null
        }
      } else {
        legKm = estimateLegKm(prevActiveStop, stop)
        const baseLegSpeed = terrain ? TRIP_TERRAIN_SPEED_KMH[terrain] : baseSpeedKmh
        const plannedTravelMin = legKm > 0 ? Math.round((legKm / baseLegSpeed) * 60) : 0
        travelMinutes = legKm > 0 ? Math.round((legKm / effectiveSpeedKmh) * 60) : 0

        if (plannedCursorMs !== null) {
          plannedArrivalMs = plannedCursorMs + plannedTravelMin * 60_000
        }

        if (status === 'concluida' && stop.checkin_em) {
          const checkinMs = Date.parse(stop.checkin_em)
          estimatedArrivalMs = Number.isFinite(checkinMs) ? checkinMs : null
        } else if (dynamicCursorMs !== null) {
          estimatedArrivalMs = dynamicCursorMs + travelMinutes * 60_000
        }

        if (prevActiveTz && prevActiveTz !== tz) {
          const refDate = new Date(estimatedArrivalMs ?? plannedArrivalMs ?? nowMs)
          tzDiffMin =
            getTimezoneOffsetMinutes(tz, refDate) -
            getTimezoneOffsetMinutes(prevActiveTz, refDate)
        }
      }

      const effectiveDateForSun = extractIsoDate(stop.data_prevista) ?? dayDateIso
      const sunsetEpochMs = calculateSunsetEpochMs(
        effectiveDateForSun,
        stop.latitude,
        stop.longitude,
      )
      const sunsetLocalTime = formatTimeInTimezone(sunsetEpochMs, tz)

      const delayMinutes =
        plannedArrivalMs !== null && estimatedArrivalMs !== null
          ? Math.round((estimatedArrivalMs - plannedArrivalMs) / 60_000)
          : null

      const arrivesAfterSunset = Boolean(
        avoidNight &&
          !isSkippedOrReplaced &&
          estimatedArrivalMs !== null &&
          sunsetEpochMs !== null &&
          estimatedArrivalMs > sunsetEpochMs,
      )

      const estimatedMinutesOfDay =
        estimatedArrivalMs !== null ? getMinutesOfDayInTimezone(estimatedArrivalMs, tz) : null

      const closingParsed = parseClockTime(closingTimeLocal)
      const missesClosingWindow = Boolean(
        !isSkippedOrReplaced &&
          status !== 'concluida' &&
          estimatedMinutesOfDay !== null &&
          closingParsed &&
          estimatedMinutesOfDay > closingParsed.hour * 60 + closingParsed.minute,
      )

      const deadlineParsed = parseClockTime(deadlineTimeLocal)
      const missesHardDeadline = Boolean(
        !isSkippedOrReplaced &&
          status !== 'concluida' &&
          estimatedMinutesOfDay !== null &&
          deadlineParsed &&
          estimatedMinutesOfDay > deadlineParsed.hour * 60 + deadlineParsed.minute,
      )

      byStopId[stop.id] = {
        stopId: stop.id,
        dayNumber: group.dayNumber,
        status: isSimulatedSkipped ? 'pulada' : status,
        binding,
        timezoneIana: tz,
        timezoneShortLabel: tzLabel,
        timezoneDiffMinutesFromPrev: tzDiffMin,
        legKm,
        effectiveSpeedKmh,
        travelMinutes,
        stayMinutes,
        plannedArrivalMs,
        estimatedArrivalMs,
        plannedLocalTime: formatTimeInTimezone(plannedArrivalMs, tz),
        estimatedLocalTime: formatTimeInTimezone(estimatedArrivalMs, tz),
        delayMinutes,
        sunsetEpochMs,
        sunsetLocalTime,
        arrivesAfterSunset,
        closingTimeLocal,
        missesClosingWindow,
        deadlineTimeLocal,
        missesHardDeadline,
        isSimulatedSkipped,
      }

      if (!isSkippedOrReplaced) {
        dayTotalKm += legKm
        lastActiveEstimatedMs = estimatedArrivalMs
        lastActiveTz = tz
        if (arrivesAfterSunset) {
          hasAfterSunsetAlert = true
        }
        if (missesClosingWindow) {
          hasClosingAlert = true
        }
        if (missesHardDeadline) {
          hasDeadlineAlert = true
        }
        if (delayMinutes !== null && (maxDelayMin === null || delayMinutes > maxDelayMin)) {
          maxDelayMin = delayMinutes
        }

        if (plannedArrivalMs !== null) {
          plannedCursorMs = plannedArrivalMs + stayMinutes * 60_000
        }

        // Regra de permanência ao vivo: na última parada concluída do dia,
        // a saída estimada nunca fica no passado se você ainda não saiu!
        if (idx === lastCheckedInIdx && estimatedArrivalMs !== null) {
          const plannedDepMs = estimatedArrivalMs + stayMinutes * 60_000
          dynamicCursorMs = Math.max(nowMs, plannedDepMs) + extraDelayMs
        } else if (estimatedArrivalMs !== null) {
          dynamicCursorMs = estimatedArrivalMs + stayMinutes * 60_000
        }

        prevActiveStop = stop
        prevActiveTz = tz
      }
    }

    byDayNumber[group.dayNumber] = {
      dayNumber: group.dayNumber,
      dateIso: dayDateIso,
      startLocalTime: formatTimeInTimezone(basePlannedDepartureMs, firstStopTz),
      endEstimatedLocalTime: formatTimeInTimezone(lastActiveEstimatedMs, lastActiveTz),
      endTimezoneShortLabel: getTimezoneShortLabel(lastActiveTz),
      totalKm: Number(dayTotalKm.toFixed(1)),
      delayMinutes: maxDelayMin,
      hasAfterSunsetAlert,
      hasClosingAlert,
      hasDeadlineAlert,
    }
  }

  return {
    byStopId,
    byDayNumber,
    rainMode,
    baseSpeedKmh,
  }
}

// ---------- Autonomia Dinâmica (Abastecimento ↔ Roadbook) ----------

export interface DynamicAutonomyAlert {
  stopId: string
  stopTitle: string
  kmPrevisto: number
  deficitKm: number
  gapKm: number
  safeAutonomyKm: number
}

export interface TripDynamicAutonomyResult {
  safeAutonomyKm: number | null
  currentRoadbookKm: number
  estimatedFuelKmRemaining: number | null
  maxReachableRoadbookKm: number | null
  fuelStopUrgencyById: Record<string, FuelStopUrgency>
  alerts: DynamicAutonomyAlert[]
  calibratedBy: 'odometro' | 'gps' | 'checkin' | 'plano'
}

export function findNearestPendingFuelStop(
  stops: readonly TripStopRecord[],
  coords: { latitude: number; longitude: number } | null | undefined,
  maxDistanceKm = 1.5,
): { stop: TripStopRecord; distanceKm: number } | null {
  if (!coords) {
    return null
  }
  let best: { stop: TripStopRecord; distanceKm: number } | null = null
  for (const stop of stops) {
    if (stop.tipo !== 'abastecimento') {
      continue
    }
    const status = resolveStopStatus(stop)
    if (status !== 'pendente') {
      continue
    }
    if (stop.latitude == null || stop.longitude == null) {
      continue
    }
    const distanceKm = calculateHaversineKm(
      coords.latitude,
      coords.longitude,
      stop.latitude,
      stop.longitude,
    )
    if (distanceKm <= maxDistanceKm && (!best || distanceKm < best.distanceKm)) {
      best = { stop, distanceKm }
    }
  }
  return best
}

export interface FuelSavedEventPayload {
  id: string
  status: 'synced' | 'pending'
  vehicleId: string
  isEdit: boolean
  viagemId: string | null
  paradaId: string | null
  odoKm: number | null
  litros: number | null
  tanqueCheio: boolean
  postoNome: string | null
  dataHora: string
  exifGps: { latitude: number; longitude: number } | null
}

export interface RefuelEventInput {
  fuelEntryId: string
  odoKm: number | null
  litros: number | null
  tanqueCheio: boolean
  postoNome: string | null
  dataHora: string
  coords: { latitude: number; longitude: number } | null
  paradaId?: string | null
}

export type RefuelRoadbookDecision =
  | {
      kind: 'already_linked'
      matchedStop: TripStopRecord
      estimatedRoadbookKm: number | null
    }
  | {
      kind: 'auto_checkin'
      matchedStop: TripStopRecord
      distanceKm: number | null
      matchReason: 'gps' | 'odometro'
      estimatedRoadbookKm: number | null
    }
  | {
      kind: 'suggest_substitute'
      candidateStop: TripStopRecord
      estimatedRoadbookKm: number | null
      activeDayNumber: number
      suggestedOrderAfterStopId: string | null
    }
  | {
      kind: 'improvised_only'
      estimatedRoadbookKm: number | null
      activeDayNumber: number
      suggestedOrderAfterStopId: string | null
    }

function normalizeMatchText(raw: string | null | undefined): string {
  if (!raw) {
    return ''
  }
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function shareMeaningfulToken(a: string | null | undefined, b: string | null | undefined): boolean {
  const normA = normalizeMatchText(a)
  const normB = normalizeMatchText(b)
  if (!normA || !normB) {
    return false
  }
  const tokensA = new Set(normA.split(' ').filter((t) => t.length >= 4 && t !== 'posto' && t !== 'auto'))
  if (tokensA.size === 0) {
    return false
  }
  return normB.split(' ').some((t) => t.length >= 4 && tokensA.has(t))
}

function parseGpsFromObservations(
  obs: string | null | undefined,
): { latitude: number; longitude: number } | null {
  if (!obs) {
    return null
  }
  const match = /GPS:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i.exec(obs)
  if (!match) {
    return null
  }
  const latitude = Number(match[1])
  const longitude = Number(match[2])
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null
  }
  return { latitude, longitude }
}

function estimateRoadbookKmFromCoords(
  stops: readonly TripStopRecord[],
  coords: { latitude: number; longitude: number },
): number | null {
  let closest: { km: number; dist: number } | null = null
  for (const stop of stops) {
    if (stop.latitude == null || stop.longitude == null || stop.km_previsto == null) {
      continue
    }
    const dist = calculateHaversineKm(
      coords.latitude,
      coords.longitude,
      stop.latitude,
      stop.longitude,
    )
    if (!closest || dist < closest.dist) {
      closest = { km: stop.km_previsto, dist }
    }
  }
  return closest ? closest.km : null
}

function calibrateRoadbookKmFromOdo(
  trip: Pick<TripRecord, 'odo_inicio'>,
  orderedStops: readonly TripStopRecord[],
  odoKm: number,
): number | null {
  let latestAnchor: { kmPrevisto: number; checkinOdoKm: number } | null = null
  for (const stop of orderedStops) {
    if (
      resolveStopStatus(stop) === 'concluida' &&
      stop.checkin_odo_km !== null &&
      stop.checkin_odo_km !== undefined &&
      stop.km_previsto !== null &&
      stop.km_previsto !== undefined
    ) {
      latestAnchor = {
        kmPrevisto: Number(stop.km_previsto),
        checkinOdoKm: Number(stop.checkin_odo_km),
      }
    }
  }

  if (latestAnchor) {
    return Math.max(0, Math.round(latestAnchor.kmPrevisto + (odoKm - latestAnchor.checkinOdoKm)))
  }

  if (trip.odo_inicio !== null && trip.odo_inicio !== undefined && Number.isFinite(trip.odo_inicio)) {
    return Math.max(0, Math.round(odoKm - Number(trip.odo_inicio)))
  }

  return null
}

export function evaluateRefuelAgainstRoadbook(params: {
  trip: Pick<TripRecord, 'odo_inicio'>
  stops: readonly TripStopRecord[]
  fuelEvent: RefuelEventInput
}): RefuelRoadbookDecision {
  const { trip, stops, fuelEvent } = params
  const grouped = groupStopsByDay(stops)
  const ordered = grouped.flatMap((g) => g.stops)

  let estimatedRoadbookKm: number | null = null
  if (fuelEvent.odoKm !== null && Number.isFinite(fuelEvent.odoKm)) {
    estimatedRoadbookKm = calibrateRoadbookKmFromOdo(trip, ordered, Number(fuelEvent.odoKm))
  }
  if (estimatedRoadbookKm === null && fuelEvent.coords) {
    estimatedRoadbookKm = estimateRoadbookKmFromCoords(ordered, fuelEvent.coords)
  }

  // Determina o dia ativo do abastecimento
  let activeDayNumber = 1
  let dayMatched = false
  if (estimatedRoadbookKm !== null && grouped.length > 0) {
    for (const g of grouped) {
      const kms = g.stops
        .map((s) => s.km_previsto)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      if (kms.length === 0) {
        continue
      }
      const minKm = Math.min(...kms)
      const maxKm = Math.max(...kms)
      if (estimatedRoadbookKm >= minKm && estimatedRoadbookKm <= maxKm) {
        activeDayNumber = g.dayNumber
        dayMatched = true
        break
      }
    }
  }

  if (!dayMatched) {
    const firstPending =
      ordered.find((s) => resolveStopStatus(s) === 'pendente' && s.tipo !== 'saida') ??
      ordered.find((s) => resolveStopStatus(s) === 'pendente') ??
      ordered[ordered.length - 1] ??
      null
    activeDayNumber = firstPending ? firstPending.dia_numero : 1
  }

  // Calcula posição sugerida para eventual parada improvisada dentro do dia ativo
  const dayStops = grouped.find((g) => g.dayNumber === activeDayNumber)?.stops ?? []
  let suggestedOrderAfterStopId: string | null = null
  if (estimatedRoadbookKm !== null) {
    for (const s of dayStops) {
      if (s.km_previsto !== null && s.km_previsto <= estimatedRoadbookKm) {
        suggestedOrderAfterStopId = s.id
      }
    }
  }
  if (!suggestedOrderAfterStopId) {
    for (const s of dayStops) {
      if (resolveStopStatus(s) === 'concluida') {
        suggestedOrderAfterStopId = s.id
      }
    }
  }

  // Caso 0: já vinculado explicitamente a uma parada
  if (fuelEvent.paradaId) {
    const linked = ordered.find((s) => s.id === fuelEvent.paradaId)
    if (linked) {
      return {
        kind: 'already_linked',
        matchedStop: linked,
        estimatedRoadbookKm,
      }
    }
  }

  // Caso 1: auto check-in por GPS (<= 1.5 km)
  const gpsMatch = findNearestPendingFuelStop(ordered, fuelEvent.coords, 1.5)
  if (gpsMatch) {
    return {
      kind: 'auto_checkin',
      matchedStop: gpsMatch.stop,
      distanceKm: gpsMatch.distanceKm,
      matchReason: 'gps',
      estimatedRoadbookKm,
    }
  }

  // Caso 1b: auto check-in por odômetro quando não há GPS (evita falso positivo urbano)
  if (!fuelEvent.coords && estimatedRoadbookKm !== null) {
    let bestOdoMatch: { stop: TripStopRecord; diffKm: number } | null = null
    for (const stop of ordered) {
      if (stop.tipo !== 'abastecimento' || resolveStopStatus(stop) !== 'pendente') {
        continue
      }
      if (stop.km_previsto === null || stop.km_previsto === undefined) {
        continue
      }
      const diffKm = Math.abs(Number(stop.km_previsto) - estimatedRoadbookKm)
      const sameNameHint = shareMeaningfulToken(fuelEvent.postoNome, stop.titulo)
      const thresholdKm = sameNameHint ? 4 : 1.5
      if (diffKm <= thresholdKm && (!bestOdoMatch || diffKm < bestOdoMatch.diffKm)) {
        bestOdoMatch = { stop, diffKm }
      }
    }
    if (bestOdoMatch) {
      return {
        kind: 'auto_checkin',
        matchedStop: bestOdoMatch.stop,
        distanceKm: Number(bestOdoMatch.diffKm.toFixed(1)),
        matchReason: 'odometro',
        estimatedRoadbookKm,
      }
    }
  }

  // Caso 2: sugere substituir posto planejado pendente no dia ativo (fallback: qualquer dia)
  const dayFuelPending = dayStops.filter(
    (s) => s.tipo === 'abastecimento' && resolveStopStatus(s) === 'pendente',
  )
  const anyFuelPending =
    dayFuelPending.length > 0
      ? dayFuelPending
      : ordered.filter((s) => s.tipo === 'abastecimento' && resolveStopStatus(s) === 'pendente')

  if (anyFuelPending.length > 0) {
    let candidate = anyFuelPending[0]!
    if (estimatedRoadbookKm !== null) {
      const scored = anyFuelPending
        .map((stop) => {
          const stopKm = stop.km_previsto
          if (stopKm === null || stopKm === undefined) {
            return { stop, score: 1_000_000 }
          }
          const signedDiff = stopKm - estimatedRoadbookKm
          // Prioriza postos ultrapassados ou até +50 km à frente
          const absDiff = Math.abs(signedDiff)
          const penalty = signedDiff > 50 ? 10_000 + absDiff : absDiff
          return { stop, score: penalty }
        })
        .sort((a, b) => a.score - b.score)
      if (scored[0]) {
        candidate = scored[0].stop
      }
    }

    return {
      kind: 'suggest_substitute',
      candidateStop: candidate,
      estimatedRoadbookKm,
      activeDayNumber,
      suggestedOrderAfterStopId,
    }
  }

  // Caso 3: não há mais posto planejado pendente
  return {
    kind: 'improvised_only',
    estimatedRoadbookKm,
    activeDayNumber,
    suggestedOrderAfterStopId,
  }
}

export function computeTripDynamicAutonomy(params: {
  trip: Pick<TripRecord, 'odo_inicio'>
  stops: readonly TripStopRecord[]
  linkedEntries: readonly FuelEntryRecord[]
  safeAutonomyKm: number | null
  avgKmPerL: number | null
  currentCoords?: { latitude: number; longitude: number } | null
}): TripDynamicAutonomyResult {
  const { trip, stops, linkedEntries, safeAutonomyKm, avgKmPerL, currentCoords } = params
  const fuelStopUrgencyById: Record<string, FuelStopUrgency> = {}
  const alerts: DynamicAutonomyAlert[] = []

  if (!safeAutonomyKm || !Number.isFinite(safeAutonomyKm) || safeAutonomyKm <= 0) {
    return {
      safeAutonomyKm: null,
      currentRoadbookKm: 0,
      estimatedFuelKmRemaining: null,
      maxReachableRoadbookKm: null,
      fuelStopUrgencyById,
      alerts,
      calibratedBy: 'plano',
    }
  }

  const ordered = groupStopsByDay(stops).flatMap((g) => g.stops)
  const odoStart =
    trip.odo_inicio !== null && trip.odo_inicio !== undefined && Number.isFinite(trip.odo_inicio)
      ? Number(trip.odo_inicio)
      : ordered.find((s) => s.checkin_odo_km != null && (s.km_previsto ?? 0) === 0)?.checkin_odo_km ??
        null

  // Encontra último abastecimento cronológico da viagem
  const sortedEntries = linkedEntries
    .slice()
    .sort((a, b) => a.data_hora.localeCompare(b.data_hora))

  const linkedParadaIds = new Set(
    sortedEntries.map((e) => e.parada_id).filter((id): id is string => Boolean(id)),
  )

  let lastFuelRoadbookKm = 0
  let availableRangeFromLastFuel = safeAutonomyKm
  let currentRoadbookKm = 0
  let calibratedBy: TripDynamicAutonomyResult['calibratedBy'] = 'plano'

  // Último check-in com km conhecido define posição mínima
  // Não reseta para tanque cheio se a parada de abastecimento já tiver lançamento vinculado em sortedEntries
  // (pois o loop abaixo trata tanque cheio vs. parcial com precisão!)
  for (const s of ordered) {
    const st = resolveStopStatus(s)
    if (st === 'concluida' && s.km_previsto !== null) {
      currentRoadbookKm = Math.max(currentRoadbookKm, s.km_previsto)
      calibratedBy = 'checkin'
      if (s.tipo === 'saida' || (s.tipo === 'abastecimento' && !linkedParadaIds.has(s.id))) {
        lastFuelRoadbookKm = Math.max(lastFuelRoadbookKm, s.km_previsto)
        availableRangeFromLastFuel = safeAutonomyKm
      }
    }
  }

  // Aplica abastecimentos reais vinculados à viagem
  for (const entry of sortedEntries) {
    let entryRoadbookKm: number | null = null

    if (entry.parada_id) {
      const matchedStop = ordered.find((s) => s.id === entry.parada_id)
      if (matchedStop && matchedStop.km_previsto !== null) {
        entryRoadbookKm = matchedStop.km_previsto
        calibratedBy = 'odometro'
      }
    }

    if (entryRoadbookKm === null && entry.odo_km !== null && odoStart !== null) {
      const delta = Number(entry.odo_km) - odoStart
      if (delta >= 0) {
        entryRoadbookKm = delta
        calibratedBy = 'odometro'
      }
    }

    if (entryRoadbookKm === null) {
      const entryCoords = parseGpsFromObservations(entry.observacoes) ?? currentCoords ?? null
      if (entryCoords) {
        const byGps = estimateRoadbookKmFromCoords(ordered, entryCoords)
        if (byGps !== null) {
          entryRoadbookKm = byGps
          calibratedBy = 'gps'
        }
      }
    }

    if (entryRoadbookKm === null) {
      entryRoadbookKm = currentRoadbookKm
    }

    const traveledSinceLastFuel = Math.max(0, entryRoadbookKm - lastFuelRoadbookKm)
    const remainingBeforeRefuel = Math.max(0, availableRangeFromLastFuel - traveledSinceLastFuel)

    if (entry.tanque_cheio) {
      availableRangeFromLastFuel = safeAutonomyKm
    } else if (entry.litros !== null && avgKmPerL && avgKmPerL > 0) {
      availableRangeFromLastFuel = Math.min(
        safeAutonomyKm,
        remainingBeforeRefuel + Number(entry.litros) * avgKmPerL,
      )
    } else {
      availableRangeFromLastFuel = remainingBeforeRefuel
    }

    lastFuelRoadbookKm = entryRoadbookKm
    currentRoadbookKm = Math.max(currentRoadbookKm, entryRoadbookKm)
  }

  const maxReachableRoadbookKm = Number((lastFuelRoadbookKm + availableRangeFromLastFuel).toFixed(1))
  const estimatedFuelKmRemaining = Number(
    Math.max(0, maxReachableRoadbookKm - currentRoadbookKm).toFixed(1),
  )

  // Avalia paradas pendentes à frente (incluindo alertas e urgência de cada posto)
  let simLastFuelKm = lastFuelRoadbookKm
  let simRangeKm = availableRangeFromLastFuel

  const futureStops = ordered.filter((s) => {
    const st = resolveStopStatus(s)
    return st === 'pendente' && s.km_previsto !== null
  })

  for (let i = 0; i < futureStops.length; i++) {
    const stop = futureStops[i]!
    const stopKm = stop.km_previsto!
    if (stopKm < currentRoadbookKm) {
      continue
    }

    const gapKm = Number((stopKm - simLastFuelKm).toFixed(1))
    if (gapKm > simRangeKm) {
      alerts.push({
        stopId: stop.id,
        stopTitle: stop.titulo,
        kmPrevisto: stopKm,
        deficitKm: Number((gapKm - simRangeKm).toFixed(1)),
        gapKm,
        safeAutonomyKm: Math.round(safeAutonomyKm),
      })
    }

    if (stop.tipo === 'abastecimento') {
      const nextStopAfterFuel = futureStops
        .slice(i + 1)
        .find((s) => s.km_previsto !== null && s.km_previsto > stopKm)
      const reachWithoutThisStop = simLastFuelKm + simRangeKm

      if (!nextStopAfterFuel || (nextStopAfterFuel.km_previsto! <= reachWithoutThisStop - 25)) {
        fuelStopUrgencyById[stop.id] = 'folga'
      } else if (nextStopAfterFuel.km_previsto! > reachWithoutThisStop) {
        fuelStopUrgencyById[stop.id] = 'critico'
      } else {
        fuelStopUrgencyById[stop.id] = 'recomendado'
      }

      simLastFuelKm = stopKm
      simRangeKm = safeAutonomyKm
    }
  }

  return {
    safeAutonomyKm: Math.round(safeAutonomyKm),
    currentRoadbookKm: Number(currentRoadbookKm.toFixed(1)),
    estimatedFuelKmRemaining,
    maxReachableRoadbookKm,
    fuelStopUrgencyById,
    alerts,
    calibratedBy,
  }
}

// ---------- Modo Pilotagem & Status Família (100% offline) ----------

export interface RidingModeAlert {
  tone: 'red' | 'amber'
  label: string
}

export interface RidingModeDayTransition {
  completedDayNumber: number
  completedStopTitle: string
  nextDayNumber: number
  nextDayDateIso: string | null
  nextDayStartTime: string | null
}

export interface RidingModeSnapshot {
  activeDayNumber: number
  dayDateIso: string | null
  lastCompletedStop: TripStopRecord | null
  nextStop: TripStopRecord | null
  nextStopEta: DynamicStopEta | null
  nextStopRemainingKm: number | null
  dayEndStop: TripStopRecord | null
  dayEndEta: DynamicStopEta | null
  fuelKmRemaining: number | null
  fuelUrgencyForNextStop: FuelStopUrgency | null
  hasFuelAlertAhead: boolean
  activeAlerts: RidingModeAlert[]
  pendingCountInDay: number
  completedCountInDay: number
  totalActiveCountInDay: number
  missedEarlierStops: TripStopRecord[]
  dayCompletedTransition: RidingModeDayTransition | null
}

export interface FamilyStatusUpdateParams {
  tripTitle: string
  vehicleLabel?: string | null
  lastCompletedStop?: TripStopRecord | null
  nextStop?: TripStopRecord | null
  nextStopEta?: DynamicStopEta | null
  nextStopRemainingKm?: number | null
  dayEndStop?: TripStopRecord | null
  dayEndEta?: DynamicStopEta | null
  rainMode?: boolean
}

export function computeRidingModeSnapshot(params: {
  trip: Pick<TripRecord, 'data_prevista_inicio' | 'data_inicio' | 'modo_chuva'>
  stops: readonly TripStopRecord[]
  timeline: TripDynamicTimelineResult
  autonomy: TripDynamicAutonomyResult | null
}): RidingModeSnapshot {
  const { trip, stops, timeline, autonomy } = params
  const grouped = groupStopsByDay(stops)
  const ordered = grouped.flatMap((g) => g.stops)

  let lastCompletedIdx = -1
  for (let i = 0; i < ordered.length; i++) {
    if (resolveStopStatus(ordered[i]!) === 'concluida') {
      lastCompletedIdx = i
    }
  }
  const lastCompletedStop = lastCompletedIdx >= 0 ? ordered[lastCompletedIdx]! : null

  // Paradas anteriores que ficaram sem check-in (não fazem o GPS mandar voltar)
  const missedEarlierStops =
    lastCompletedIdx > 0
      ? ordered
          .slice(0, lastCompletedIdx)
          .filter((s) => s.tipo !== 'saida' && resolveStopStatus(s) === 'pendente')
      : []

  // Olha apenas para frente da última parada concluída
  const stopsAhead = lastCompletedIdx >= 0 ? ordered.slice(lastCompletedIdx + 1) : ordered
  const nextStop =
    stopsAhead.find((s) => resolveStopStatus(s) === 'pendente' && s.tipo !== 'saida') ??
    stopsAhead.find((s) => resolveStopStatus(s) === 'pendente') ??
    null

  const activeDayNumber =
    nextStop?.dia_numero ?? ordered[ordered.length - 1]?.dia_numero ?? 1
  const dayGroup = grouped.find((g) => g.dayNumber === activeDayNumber)
  const dayStops = dayGroup?.stops ?? []
  const dayDateIso =
    timeline.byDayNumber[activeDayNumber]?.dateIso ??
    resolveTripDayDateIso(trip, activeDayNumber, dayStops)

  // Detecta virada de dia limpa (ex.: terminou o Pernoite no Dia 1 e próxima parada é no Dia 2)
  let dayCompletedTransition: RidingModeDayTransition | null = null
  if (lastCompletedStop && nextStop) {
    const completedDay = lastCompletedStop.dia_numero || 1
    const nextDay = nextStop.dia_numero || 1
    const hasPendingAheadInCompletedDay = stopsAhead.some(
      (s) => (s.dia_numero || 1) === completedDay && resolveStopStatus(s) === 'pendente',
    )
    if (nextDay > completedDay && !hasPendingAheadInCompletedDay) {
      dayCompletedTransition = {
        completedDayNumber: completedDay,
        completedStopTitle: lastCompletedStop.titulo,
        nextDayNumber: nextDay,
        nextDayDateIso: dayDateIso,
        nextDayStartTime: timeline.byDayNumber[nextDay]?.startLocalTime ?? null,
      }
    }
  }

  const activeDayStops = dayStops.filter((s) => {
    const st = resolveStopStatus(s)
    return st !== 'pulada' && st !== 'substituida'
  })
  const dayEndStop = activeDayStops[activeDayStops.length - 1] ?? null

  const nextStopEta = nextStop ? (timeline.byStopId[nextStop.id] ?? null) : null
  const dayEndEta = dayEndStop ? (timeline.byStopId[dayEndStop.id] ?? null) : null

  let nextStopRemainingKm: number | null = null
  if (nextStop && nextStop.km_previsto !== null && nextStop.km_previsto !== undefined) {
    const refKm = Math.max(
      autonomy?.currentRoadbookKm ?? 0,
      lastCompletedStop?.km_previsto ?? 0,
    )
    if (refKm > 0 && nextStop.km_previsto >= refKm) {
      nextStopRemainingKm = Math.round(nextStop.km_previsto - refKm)
    } else if (nextStopEta && nextStopEta.legKm > 0) {
      nextStopRemainingKm = Math.round(nextStopEta.legKm)
    } else {
      nextStopRemainingKm = Math.round(nextStop.km_previsto)
    }
  } else if (nextStopEta && nextStopEta.legKm > 0) {
    nextStopRemainingKm = Math.round(nextStopEta.legKm)
  }

  const fuelKmRemaining =
    autonomy?.estimatedFuelKmRemaining !== null &&
    autonomy?.estimatedFuelKmRemaining !== undefined
      ? Math.round(autonomy.estimatedFuelKmRemaining)
      : null

  const fuelUrgencyForNextStop =
    nextStop && nextStop.tipo === 'abastecimento'
      ? (autonomy?.fuelStopUrgencyById[nextStop.id] ?? null)
      : null

  const hasFuelAlertAhead = Boolean(autonomy && autonomy.alerts.length > 0)

  const activeAlerts: RidingModeAlert[] = []
  if (nextStopEta?.missesHardDeadline) {
    activeAlerts.push({
      tone: 'red',
      label: `Atraso no limite (${nextStopEta.deadlineTimeLocal})`,
    })
  } else if (nextStopEta?.missesClosingWindow) {
    activeAlerts.push({
      tone: 'red',
      label: `Chegada após fechar (${nextStopEta.closingTimeLocal})`,
    })
  }

  if (nextStopEta?.arrivesAfterSunset) {
    activeAlerts.push({
      tone: 'amber',
      label: `Após pôr do sol (${nextStopEta.sunsetLocalTime})`,
    })
  } else if (dayEndEta?.arrivesAfterSunset && dayEndStop?.id !== nextStop?.id) {
    activeAlerts.push({
      tone: 'amber',
      label: `Fim do dia após o sol (${dayEndEta.sunsetLocalTime})`,
    })
  }

  if (autonomy && autonomy.alerts.length > 0) {
    const firstAlert = autonomy.alerts[0]!
    activeAlerts.push({
      tone: 'red',
      label: `Tanque: faltam ~${Math.round(firstAlert.deficitKm)} km até ${firstAlert.stopTitle}`,
    })
  }

  if (trip.modo_chuva) {
    activeAlerts.push({
      tone: 'amber',
      label: 'Modo Chuva ativo (-20% vel.)',
    })
  }

  const completedCountInDay = activeDayStops.filter(
    (s) => resolveStopStatus(s) === 'concluida',
  ).length
  const pendingCountInDay = activeDayStops.filter(
    (s) => resolveStopStatus(s) === 'pendente',
  ).length

  return {
    activeDayNumber,
    dayDateIso,
    lastCompletedStop,
    nextStop,
    nextStopEta,
    nextStopRemainingKm,
    dayEndStop,
    dayEndEta,
    fuelKmRemaining,
    fuelUrgencyForNextStop,
    hasFuelAlertAhead,
    activeAlerts,
    pendingCountInDay,
    completedCountInDay,
    totalActiveCountInDay: activeDayStops.length,
    missedEarlierStops,
    dayCompletedTransition,
  }
}

export function buildFamilyStatusWhatsAppMessage(params: FamilyStatusUpdateParams): string {
  const lines: string[] = []
  const vehicleSuffix = params.vehicleLabel?.trim() ? ` (${params.vehicleLabel.trim()})` : ''
  lines.push(`🏍️ Atualização da viagem: ${params.tripTitle}${vehicleSuffix}`)

  if (params.lastCompletedStop) {
    const checkinMs = params.lastCompletedStop.checkin_em
      ? Date.parse(params.lastCompletedStop.checkin_em)
      : Number.NaN
    const checkinTimeLocal = Number.isFinite(checkinMs)
      ? formatTimeInTimezone(checkinMs, resolveStopTimezoneIana(params.lastCompletedStop))
      : null
    lines.push(
      `✅ Última parada: ${params.lastCompletedStop.titulo}${checkinTimeLocal ? ` (${checkinTimeLocal})` : ''}`,
    )
  }

  if (params.nextStop) {
    const etaPart = params.nextStopEta?.estimatedLocalTime
      ? ` — previsão ${params.nextStopEta.estimatedLocalTime} ${params.nextStopEta.timezoneShortLabel}`
      : ''
    const kmPart =
      params.nextStopRemainingKm !== null && params.nextStopRemainingKm !== undefined
        ? ` (~${params.nextStopRemainingKm.toLocaleString('pt-BR')} km)`
        : ''
    lines.push(`📍 Próximo destino: ${params.nextStop.titulo}${etaPart}${kmPart}`)
  }

  if (
    params.dayEndStop &&
    params.dayEndStop.id !== params.nextStop?.id &&
    params.dayEndEta?.estimatedLocalTime
  ) {
    lines.push(
      `🏁 Fim do dia (${params.dayEndStop.titulo}): est. ${params.dayEndEta.estimatedLocalTime} ${params.dayEndEta.timezoneShortLabel}`,
    )
  }

  if (params.rainMode) {
    lines.push('🌧️ Rodando com cautela (chuva na estrada).')
  }

  lines.push('Tudo certo por aqui!')
  return lines.join('\n')
}

export function buildFamilyStatusWhatsAppUrl(params: FamilyStatusUpdateParams): string {
  const text = buildFamilyStatusWhatsAppMessage(params)
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

