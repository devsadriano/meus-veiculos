export type RouteSegmentStatus = 'interditado' | 'atencao' | 'normal'

export type WeatherSeverity = 'chuva_forte' | 'chuva_moderada' | 'tempo_firme'

export interface RouteSegmentCondition {
  trecho: string
  rodovia: string | null
  status: RouteSegmentStatus
  motivo: string
  desvio_sugerido: string | null
  atualizado_em: string | null
}

export interface RouteConditionSource {
  title: string
  url: string
}

export interface RouteStopWeatherAlert {
  stop_id: string | null
  label: string
  data: string | null
  precip_mm: number | null
  precip_prob_max: number | null
  wind_max_kmh: number | null
  severity: WeatherSeverity
}

export interface TripRouteConditionsReport {
  checked_at: string
  scope_key: string
  scope_label: string
  overall_status: RouteSegmentStatus
  resumo: string
  trechos: RouteSegmentCondition[]
  clima_paradas: RouteStopWeatherAlert[]
  sources: RouteConditionSource[]
  search_queries: string[]
  disclaimer: string
}

export interface SanitizedRouteConditionsBody {
  overall_status: RouteSegmentStatus
  resumo: string
  trechos: RouteSegmentCondition[]
  disclaimer: string | null
}

export function classifyWeatherSeverity(
  precipMm: number | null | undefined,
  precipProbMax: number | null | undefined,
  windMaxKmh: number | null | undefined
): WeatherSeverity {
  const mm = typeof precipMm === 'number' && Number.isFinite(precipMm) ? precipMm : 0
  const prob = typeof precipProbMax === 'number' && Number.isFinite(precipProbMax) ? precipProbMax : 0
  const wind = typeof windMaxKmh === 'number' && Number.isFinite(windMaxKmh) ? windMaxKmh : 0

  if (mm >= 25 || (mm >= 15 && prob >= 70) || wind >= 55) {
    return 'chuva_forte'
  }
  if (mm >= 5 || prob >= 50 || wind >= 38) {
    return 'chuva_moderada'
  }
  return 'tempo_firme'
}

function normalizeStatus(raw: unknown): RouteSegmentStatus {
  const str = String(raw ?? '').trim().toLowerCase()
  if (
    str === 'interditado' ||
    str === 'bloqueado' ||
    str === 'fechado' ||
    str.includes('interditad') ||
    str.includes('bloquead')
  ) {
    return 'interditado'
  }
  if (
    str === 'atencao' ||
    str === 'atenção' ||
    str === 'parcial' ||
    str === 'alerta' ||
    str.includes('aten') ||
    str.includes('pare e siga') ||
    str.includes('cuidado')
  ) {
    return 'atencao'
  }
  return 'normal'
}

function extractJsonCandidate(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim()
  }

  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1).trim()
  }

  return trimmed
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Robustly extracts and validates the JSON report returned by Gemini Search Grounding.
 * Works whether passed an object or a raw string (including markdown-fenced JSON).
 */
export function sanitizeRouteConditionsPayload(raw: unknown): SanitizedRouteConditionsBody {
  let parsed: Record<string, unknown> | null = null

  if (typeof raw === 'string') {
    const candidate = extractJsonCandidate(raw)
    if (candidate) {
      try {
        const value = JSON.parse(candidate)
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          parsed = value as Record<string, unknown>
        }
      } catch {
        parsed = null
      }
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    parsed = raw as Record<string, unknown>
  }

  if (!parsed) {
    const fallbackText = typeof raw === 'string' ? raw.trim().slice(0, 500) : ''
    return {
      overall_status: 'atencao',
      resumo:
        fallbackText ||
        'Não foi possível estruturar a resposta da verificação automática. Confirme nos canais oficiais (PRF, DNIT, Agesul/DER) antes de sair.',
      trechos: [],
      disclaimer:
        'Confirme condições em tempo real via PRF (191), concessionárias ou Google Maps/Waze antes de pegar a estrada.'
    }
  }

  const rawTrechos = Array.isArray(parsed.trechos) ? parsed.trechos : []
  const trechos: RouteSegmentCondition[] = rawTrechos
    .map((item): RouteSegmentCondition | null => {
      if (!item || typeof item !== 'object') return null
      const obj = item as Record<string, unknown>
      const trecho = asNonEmptyString(obj.trecho)
      const motivo = asNonEmptyString(obj.motivo) ?? 'Sem detalhes adicionais encontrados.'
      if (!trecho) return null
      return {
        trecho,
        rodovia: asNonEmptyString(obj.rodovia),
        status: normalizeStatus(obj.status),
        motivo,
        desvio_sugerido: asNonEmptyString(obj.desvio_sugerido),
        atualizado_em: asNonEmptyString(obj.atualizado_em)
      }
    })
    .filter((item): item is RouteSegmentCondition => item !== null)

  let overallStatus = normalizeStatus(parsed.overall_status)
  if (trechos.some(t => t.status === 'interditado')) {
    overallStatus = 'interditado'
  } else if (overallStatus === 'normal' && trechos.some(t => t.status === 'atencao')) {
    overallStatus = 'atencao'
  }

  const resumo =
    asNonEmptyString(parsed.resumo) ??
    (overallStatus === 'interditado'
      ? 'Foram encontrados trechos com possível interdição na rota pesquisada.'
      : overallStatus === 'atencao'
        ? 'Há pontos de atenção ou obras/chuva relatados ao longo da rota.'
        : 'Nenhuma interdição ativa confirmada nas fontes consultadas.')

  return {
    overall_status: overallStatus,
    resumo,
    trechos,
    disclaimer: asNonEmptyString(parsed.disclaimer)
  }
}

