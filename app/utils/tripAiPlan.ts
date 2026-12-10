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

export interface AiTripStopPlan {
  dia_numero: number
  titulo: string
  tipo: TripStopType
  km_previsto: number | null
  local_busca: string | null
  observacoes: string | null
}

export interface AiTripChecklistPlan {
  categoria: TripChecklistCategory
  titulo: string
}

export interface AiTripPlanResult {
  titulo: string
  origem: string | null
  destino: string | null
  km_estimado: number | null
  observacoes: string | null
  paradas: AiTripStopPlan[]
  checklist: AiTripChecklistPlan[]
}

const VALID_STOP_TYPES = new Set<string>(TRIP_STOP_TYPE_OPTIONS.map((o) => o.value))
const VALID_CHECKLIST_CATEGORIES = new Set<string>(
  TRIP_CHECKLIST_CATEGORY_OPTIONS.map((o) => o.value),
)

const MAX_STOPS = 60
const MAX_CHECKLIST_ITEMS = 25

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

export function sanitizeAiTripPlan(raw: unknown): AiTripPlanResult {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}

  const titulo = cleanText(obj.titulo, 120) ?? 'Viagem Planejada'
  const origem = cleanText(obj.origem, 120)
  const destino = cleanText(obj.destino, 120)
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

    validStops.push({
      index: i,
      stop: {
        dia_numero: cleanDayNumber(stopObj.dia_numero),
        titulo: stopTitulo,
        tipo,
        km_previsto: cleanNonNegativeInt(stopObj.km_previsto),
        local_busca: cleanText(stopObj.local_busca, 120),
        observacoes: cleanText(stopObj.observacoes, 300),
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
    km_estimado,
    observacoes,
    paradas: validStops.map((s) => s.stop),
    checklist,
  }
}

