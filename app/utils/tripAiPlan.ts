import type { TripStopBinding, TripTerrainProfile } from './tripDynamics'
import {
  TRIP_CHECKLIST_CATEGORY_OPTIONS,
  TRIP_STOP_TYPE_OPTIONS,
  type TripChecklistCategory,
  type TripStopType,
} from './tripHelpers'

export type AiTripHelpLevel = 'basico' | 'medio' | 'avancado'

export interface AiTripHelpLevelOption {
  value: AiTripHelpLevel
  label: string
  subtitle: string
  description: string
}

export const AI_TRIP_HELP_LEVEL_OPTIONS: ReadonlyArray<AiTripHelpLevelOption> = [
  {
    value: 'basico',
    label: 'Básico',
    subtitle: 'Fiel ao plano',
    description: 'Apenas estrutura fielmente o texto ou PDF sem inventar paradas extras.',
  },
  {
    value: 'medio',
    label: 'Médio',
    subtitle: 'Completar',
    description: 'Mantém 100% do seu plano e completa abastecimentos pela autonomia, GPS e checklist.',
  },
  {
    value: 'avancado',
    label: 'Avançado',
    subtitle: 'Guia completo',
    description: 'Segue suas regras e enriquece com mirantes, paradas de descanso, dicas de estrada e checklist detalhado.',
  },
]

const VALID_HELP_LEVELS = new Set<string>(AI_TRIP_HELP_LEVEL_OPTIONS.map((o) => o.value))

export function sanitizeAiHelpLevel(value: unknown): AiTripHelpLevel {
  if (typeof value !== 'string') {
    return 'medio'
  }
  const normalized = value.trim().toLowerCase()
  return VALID_HELP_LEVELS.has(normalized) ? (normalized as AiTripHelpLevel) : 'medio'
}

export interface AiTripAnchorInput {
  local: string
  tipo_vinculo: 'pernoite' | 'compromisso' | 'obrigatorio'
  dia_numero?: number | null
  horario_limite?: string | null
}

export interface AiTripStopPlan {
  dia_numero: number
  titulo: string
  tipo: TripStopType
  data_prevista: string | null
  horario_previsto: string | null
  km_previsto: number | null
  local_busca: string | null
  observacoes: string | null
  tipo_vinculo: TripStopBinding | null
  tempo_parada_min: number | null
  janela_fecha: string | null
  compromisso_ate: string | null
  perfil_terreno: TripTerrainProfile | null
}

export interface AiTripChecklistPlan {
  categoria: TripChecklistCategory
  titulo: string
}

export interface AiTripPlanResult {
  titulo: string
  origem: string | null
  destino: string | null
  data_prevista_inicio: string | null
  data_prevista_fim: string | null
  km_estimado: number | null
  observacoes: string | null
  paradas: AiTripStopPlan[]
  checklist: AiTripChecklistPlan[]
}

const VALID_STOP_TYPES = new Set<string>(TRIP_STOP_TYPE_OPTIONS.map((o) => o.value))
const VALID_CHECKLIST_CATEGORIES = new Set<string>(
  TRIP_CHECKLIST_CATEGORY_OPTIONS.map((o) => o.value),
)
const VALID_BINDINGS = new Set<string>([
  'pernoite',
  'compromisso',
  'obrigatorio',
  'autonomia',
  'opcional',
])
const VALID_ANCHOR_BINDINGS = new Set<string>(['pernoite', 'compromisso', 'obrigatorio'])
const VALID_TERRAINS = new Set<string>(['duplicada', 'simples', 'serra', 'terra'])

const MAX_STOPS = 60
const MAX_CHECKLIST_ITEMS = 25
const MAX_ANCHORS = 25

function cleanClockHhmm(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return null
  }
  const match = /^(\d{1,2})[h:](\d{2})$/i.exec(trimmed)
  if (match) {
    const h = Number(match[1])
    const m = Number(match[2])
    if (Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
    return null
  }
  const hourOnly = /^(\d{1,2})h$/i.exec(trimmed)
  if (hourOnly) {
    const h = Number(hourOnly[1])
    if (Number.isInteger(h) && h >= 0 && h <= 23) {
      return `${String(h).padStart(2, '0')}:00`
    }
  }
  return null
}

function cleanDurationMinutes(value: unknown): number | null {
  const parsed = cleanNonNegativeInt(value)
  if (parsed === null || parsed > 720) {
    return null
  }
  return parsed
}

export function sanitizeAiAnchors(raw: unknown): AiTripAnchorInput[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const result: AiTripAnchorInput[] = []
  for (const item of raw) {
    if (result.length >= MAX_ANCHORS) {
      break
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue
    }
    const obj = item as Record<string, unknown>
    const local = cleanText(obj.local, 120)
    if (!local) {
      continue
    }
    const rawBinding =
      typeof obj.tipo_vinculo === 'string' ? obj.tipo_vinculo.trim().toLowerCase() : ''
    const tipo_vinculo: AiTripAnchorInput['tipo_vinculo'] = VALID_ANCHOR_BINDINGS.has(rawBinding)
      ? (rawBinding as AiTripAnchorInput['tipo_vinculo'])
      : 'obrigatorio'
    const parsedDay = cleanNonNegativeInt(obj.dia_numero)
    const dia_numero = parsedDay !== null && parsedDay >= 1 ? Math.min(30, parsedDay) : null
    const horario_limite = cleanClockHhmm(obj.horario_limite)

    result.push({
      local,
      tipo_vinculo,
      dia_numero,
      horario_limite,
    })
  }
  return result
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized || normalized.toLowerCase() === 'null') {
    return null
  }
  return normalized.length > maxLength ? normalized.slice(0, maxLength).trim() : normalized
}

function cleanNonNegativeInt(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return null
    }
    return Math.round(value)
  }
  if (typeof value === 'string') {
    const num = Number(value.trim().replace(',', '.'))
    if (!Number.isFinite(num) || num < 0) {
      return null
    }
    return Math.round(num)
  }
  return null
}

function cleanDayNumber(value: unknown): number {
  const parsed = cleanNonNegativeInt(value)
  if (parsed === null || parsed < 1) {
    return 1
  }
  return Math.min(30, parsed)
}

function cleanIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return null
  }

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    const day = Number(isoMatch[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
    }
    return null
  }

  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed)
  if (brMatch) {
    const day = Number(brMatch[1])
    const month = Number(brMatch[2])
    const year = Number(brMatch[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`
    }
  }

  return null
}

export function sanitizeAiTripPlan(raw: unknown): AiTripPlanResult {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}

  const titulo = cleanText(obj.titulo, 120) ?? 'Viagem Planejada'
  const origem = cleanText(obj.origem, 120)
  const destino = cleanText(obj.destino, 120)
  const data_prevista_inicio = cleanIsoDate(obj.data_prevista_inicio)
  const data_prevista_fim = cleanIsoDate(obj.data_prevista_fim)
  const km_estimado = cleanNonNegativeInt(obj.km_estimado)
  const observacoes = cleanText(obj.observacoes, 800)

  const rawStops = Array.isArray(obj.paradas) ? obj.paradas : []
  const validStops: Array<{ index: number; stop: AiTripStopPlan }> = []

  for (let i = 0; i < rawStops.length && validStops.length < MAX_STOPS; i++) {
    const item = rawStops[i]
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue
    }
    const stopObj = item as Record<string, unknown>
    const stopTitulo = cleanText(stopObj.titulo, 120)
    if (!stopTitulo) {
      continue
    }

    const rawTipo = typeof stopObj.tipo === 'string' ? stopObj.tipo.trim().toLowerCase() : ''
    const tipo: TripStopType = VALID_STOP_TYPES.has(rawTipo)
      ? (rawTipo as TripStopType)
      : 'parada'

    const rawBinding =
      typeof stopObj.tipo_vinculo === 'string' ? stopObj.tipo_vinculo.trim().toLowerCase() : ''
    const tipo_vinculo: TripStopBinding | null = VALID_BINDINGS.has(rawBinding)
      ? (rawBinding as TripStopBinding)
      : null

    const rawTerrain =
      typeof stopObj.perfil_terreno === 'string' ? stopObj.perfil_terreno.trim().toLowerCase() : ''
    const perfil_terreno: TripTerrainProfile | null = VALID_TERRAINS.has(rawTerrain)
      ? (rawTerrain as TripTerrainProfile)
      : null

    validStops.push({
      index: i,
      stop: {
        dia_numero: cleanDayNumber(stopObj.dia_numero),
        titulo: stopTitulo,
        tipo,
        data_prevista: cleanIsoDate(stopObj.data_prevista),
        horario_previsto: cleanText(stopObj.horario_previsto, 40),
        km_previsto: cleanNonNegativeInt(stopObj.km_previsto),
        local_busca: cleanText(stopObj.local_busca, 120),
        observacoes: cleanText(stopObj.observacoes, 300),
        tipo_vinculo,
        tempo_parada_min: cleanDurationMinutes(stopObj.tempo_parada_min),
        janela_fecha: cleanClockHhmm(stopObj.janela_fecha),
        compromisso_ate: cleanClockHhmm(stopObj.compromisso_ate),
        perfil_terreno,
      },
    })
  }

  validStops.sort((a, b) => {
    const dayDiff = a.stop.dia_numero - b.stop.dia_numero
    return dayDiff !== 0 ? dayDiff : a.index - b.index
  })

  const rawChecklist = Array.isArray(obj.checklist) ? obj.checklist : []
  const checklist: AiTripChecklistPlan[] = []

  for (const item of rawChecklist) {
    if (checklist.length >= MAX_CHECKLIST_ITEMS) {
      break
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue
    }
    const checkObj = item as Record<string, unknown>
    const checkTitulo = cleanText(checkObj.titulo, 120)
    if (!checkTitulo) {
      continue
    }

    const rawCat =
      typeof checkObj.categoria === 'string' ? checkObj.categoria.trim().toLowerCase() : ''
    const categoria: TripChecklistCategory = VALID_CHECKLIST_CATEGORIES.has(rawCat)
      ? (rawCat as TripChecklistCategory)
      : 'geral'

    checklist.push({
      categoria,
      titulo: checkTitulo,
    })
  }

  return {
    titulo,
    origem,
    destino,
    data_prevista_inicio,
    data_prevista_fim,
    km_estimado,
    observacoes,
    paradas: validStops.map((s) => s.stop),
    checklist,
  }
}

