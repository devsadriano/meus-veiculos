import { GoogleGenAI } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'
import {
  parseGoogleMapsDirectionsUrl,
  type ParsedMapsWaypoint,
} from '~/utils/tripOfflineGps'
import {
  classifyWeatherSeverity,
  sanitizeRouteConditionsPayload,
  type RouteConditionSource,
  type RouteStopWeatherAlert,
  type TripRouteConditionsReport,
} from '~/utils/tripRouteConditions'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

interface RouteCheckStopInput {
  id?: string | null
  titulo?: string | null
  local_busca?: string | null
  dia_numero?: number | null
  data_prevista?: string | null
  latitude?: number | null
  longitude?: number | null
}

interface VerificarRotaBody {
  tripId?: string | null
  tripTitle?: string | null
  origem?: string | null
  destino?: string | null
  dayNumber?: number | null
  mapsUrl?: string | null
  stops?: RouteCheckStopInput[]
}

interface OpenMeteoDailyResponse {
  daily?: {
    time?: string[]
    precipitation_sum?: Array<number | null>
    precipitation_probability_max?: Array<number | null>
    wind_speed_10m_max?: Array<number | null>
  }
}

const MODEL_FALLBACKS = ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'] as const

function extractReadableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Falha ao consultar condições da rota.'
  let msg = raw.trim()
  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string } }
    if (parsed?.error?.message) {
      msg = parsed.error.message.trim()
    }
  } catch {
    // Mantém texto original
  }
  const lower = msg.toLowerCase()
  if (lower.includes('api key not valid') || lower.includes('permission denied')) {
    return 'Chave da API Gemini inválida ou sem permissão.'
  }
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'Limite de uso da API Gemini atingido temporariamente. Tente novamente em instantes.'
  }
  return msg.length > 220 ? `${msg.slice(0, 217)}...` : msg
}

function parseGroundingMetadata(candidate: unknown): {
  sources: RouteConditionSource[]
  searchQueries: string[]
} {
  const meta = (candidate as { groundingMetadata?: Record<string, unknown> } | undefined)?.groundingMetadata
  if (!meta) {
    return { sources: [], searchQueries: [] }
  }

  const seenUrls = new Set<string>()
  const sources: RouteConditionSource[] = []
  const chunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : []
  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } } | undefined)?.web
    const url = typeof web?.uri === 'string' ? web.uri.trim() : ''
    if (!url || !/^https?:\/\//i.test(url) || seenUrls.has(url)) {
      continue
    }
    seenUrls.add(url)
    const title = typeof web?.title === 'string' && web.title.trim() ? web.title.trim() : url
    sources.push({ title, url })
  }

  const searchQueries = Array.isArray(meta.webSearchQueries)
    ? meta.webSearchQueries
        .map(q => (typeof q === 'string' ? q.trim() : ''))
        .filter(Boolean)
        .slice(0, 10)
    : []

  return { sources: sources.slice(0, 12), searchQueries }
}

async function fetchWeatherAlertsForPoints(
  points: Array<{
    stopId: string | null
    label: string
    dateIso: string | null
    latitude: number
    longitude: number
  }>,
): Promise<RouteStopWeatherAlert[]> {
  const limited = points.slice(0, 8)
  if (limited.length === 0) {
    return []
  }

  const tasks = limited.map(async (pt): Promise<RouteStopWeatherAlert | null> => {
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast` +
        `?latitude=${pt.latitude}` +
        `&longitude=${pt.longitude}` +
        `&daily=precipitation_sum,precipitation_probability_max,wind_speed_10m_max` +
        `&forecast_days=16` +
        `&timezone=America%2FSao_Paulo`

      const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
      if (!res.ok) {
        return null
      }
      const data = (await res.json()) as OpenMeteoDailyResponse
      const times = data.daily?.time ?? []
      const precipArr = data.daily?.precipitation_sum ?? []
      const probArr = data.daily?.precipitation_probability_max ?? []
      const windArr = data.daily?.wind_speed_10m_max ?? []
      if (times.length === 0) {
        return null
      }

      let idx = -1
      if (pt.dateIso) {
        idx = times.indexOf(pt.dateIso)
      }
      // Se a data estiver fora do horizonte de 16 dias ou não informada, usa o pior dia dos próximos 3 dias
      if (idx === -1) {
        const horizon = Math.min(3, times.length)
        let worstScore = -1
        for (let i = 0; i < horizon; i++) {
          const score = (precipArr[i] ?? 0) + (probArr[i] ?? 0) * 0.1 + (windArr[i] ?? 0) * 0.15
          if (score > worstScore) {
            worstScore = score
            idx = i
          }
        }
      }

      if (idx < 0 || idx >= times.length) {
        return null
      }

      const precipMm = precipArr[idx] != null ? Number(Number(precipArr[idx]).toFixed(1)) : null
      const precipProbMax = probArr[idx] != null ? Math.round(Number(probArr[idx])) : null
      const windMaxKmh = windArr[idx] != null ? Math.round(Number(windArr[idx])) : null

      return {
        stop_id: pt.stopId,
        label: pt.label,
        data: times[idx] ?? null,
        precip_mm: precipMm,
        precip_prob_max: precipProbMax,
        wind_max_kmh: windMaxKmh,
        severity: classifyWeatherSeverity(precipMm, precipProbMax, windMaxKmh),
      }
    } catch {
      return null
    }
  })

  const settled = await Promise.allSettled(tasks)
  return settled
    .map(item => (item.status === 'fulfilled' ? item.value : null))
    .filter((item): item is RouteStopWeatherAlert => item !== null)
}

export default defineEventHandler(
  async (
    event,
  ): Promise<{
    report: TripRouteConditionsReport
    extractedWaypoints: ParsedMapsWaypoint[]
  }> => {
    const user = await serverSupabaseUser(event)
    if (!user?.sub) {
      throw createError({
        statusCode: 401,
        statusMessage: 'UNAUTHORIZED',
        message: 'Usuário não autenticado.',
      })
    }

    const config = useRuntimeConfig(event)
    const apiKey = String(config.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
    if (!apiKey) {
      throw createError({
        statusCode: 503,
        statusMessage: 'GEMINI_KEY_MISSING',
        message: 'GEMINI_API_KEY não configurada no servidor.',
      })
    }

    const body = await readBody<VerificarRotaBody>(event)
    const mapsUrl = typeof body?.mapsUrl === 'string' ? body.mapsUrl.trim() : ''
    const extractedWaypoints = mapsUrl ? parseGoogleMapsDirectionsUrl(mapsUrl) : []

    const rawStops = Array.isArray(body?.stops) ? body.stops : []
    const dayNumber =
      typeof body?.dayNumber === 'number' && Number.isFinite(body.dayNumber) && body.dayNumber >= 1
        ? Math.round(body.dayNumber)
        : null

    const scopedStops = dayNumber
      ? rawStops.filter(s => s?.dia_numero === dayNumber)
      : rawStops

    const tripTitle = typeof body?.tripTitle === 'string' ? body.tripTitle.trim() : 'Roteiro de Viagem'
    const origem = typeof body?.origem === 'string' ? body.origem.trim() : ''
    const destino = typeof body?.destino === 'string' ? body.destino.trim() : ''

    const scopeKey = dayNumber ? `day:${dayNumber}` : 'all'
    const scopeLabel = dayNumber ? `Dia ${dayNumber}` : 'Rota completa'

    if (scopedStops.length === 0 && extractedWaypoints.length === 0 && !origem && !destino) {
      throw createError({
        statusCode: 400,
        statusMessage: 'EMPTY_ROUTE',
        message: 'Informe paradas, origem/destino ou um link do Google Maps para verificar a rota.',
      })
    }

    await enforceAiQuota(event, 'assistente')

    // Prepara pontos com coordenadas para consulta paralela de clima no Open-Meteo
    const weatherPoints: Array<{
      stopId: string | null
      label: string
      dateIso: string | null
      latitude: number
      longitude: number
    }> = []

    for (const s of scopedStops) {
      if (
        typeof s?.latitude === 'number' &&
        Number.isFinite(s.latitude) &&
        typeof s?.longitude === 'number' &&
        Number.isFinite(s.longitude)
      ) {
        weatherPoints.push({
          stopId: typeof s.id === 'string' ? s.id : null,
          label: (s.titulo || s.local_busca || 'Parada').trim(),
          dateIso: typeof s.data_prevista === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.data_prevista)
            ? s.data_prevista
            : null,
          latitude: s.latitude,
          longitude: s.longitude,
        })
      }
    }

    if (weatherPoints.length === 0 && extractedWaypoints.length > 0) {
      for (const wp of extractedWaypoints) {
        if (wp.latitude != null && wp.longitude != null) {
          weatherPoints.push({
            stopId: null,
            label: wp.label,
            dateIso: null,
            latitude: wp.latitude,
            longitude: wp.longitude,
          })
        }
      }
    }

    const weatherPromise = fetchWeatherAlertsForPoints(weatherPoints)

    const todayBr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
    }).format(new Date())

    const stopDescriptions = scopedStops
      .map((s, idx) => {
        const parts = [`${idx + 1}. ${(s.titulo || s.local_busca || 'Parada').trim()}`]
        if (s.local_busca && s.local_busca.trim() !== (s.titulo || '').trim()) {
          parts.push(`(${s.local_busca.trim()})`)
        }
        if (s.data_prevista) {
          parts.push(`[data: ${s.data_prevista}]`)
        }
        return parts.join(' ')
      })
      .join('\n')

    const waypointDescriptions = extractedWaypoints
      .map((wp, idx) => {
        const coord = wp.latitude != null && wp.longitude != null ? ` [${wp.latitude}, ${wp.longitude}]` : ''
        return `${idx + 1}. ${wp.label}${coord}`
      })
      .join('\n')

    const promptText = [
      `Data de hoje (Brasil): ${todayBr}.`,
      `Viagem: ${tripTitle} — Escopo: ${scopeLabel}.`,
      origem || destino ? `Origem/Destino: ${origem || '—'} -> ${destino || '—'}.` : null,
      stopDescriptions ? `Paradas do roteiro:\n${stopDescriptions}` : null,
      waypointDescriptions ? `Pontos extraídos do link Google Maps:\n${waypointDescriptions}` : null,
      '',
      'Use a Busca do Google (Google Search) para pesquisar notícias recentes e boletins oficiais (PRF, DNIT, DER, Agesul, BPMRv, concessionárias, prefeituras) sobre:',
      '- Interdições totais ou parciais (pare e siga), pontes interditadas/danificadas, quedas de barreira, alagamentos, obras ou erosão por chuvas nas rodovias que ligam essas cidades.',
      '- Cite o nome das rodovias (ex.: BR-262, MS-040, MS-338, BR-376, PR-323, etc.) quando encontradas.',
      '',
      'IMPORTANTE: Responda APENAS com um objeto JSON válido (sem texto antes ou depois, sem markdown se possível) exatamente neste formato:',
      JSON.stringify({
        overall_status: 'interditado | atencao | normal',
        resumo: 'Resumo objetivo de 1 a 3 frases sobre a situação atual da rota.',
        trechos: [
          {
            trecho: 'Ex.: Campo Grande -> Santa Rita do Pardo',
            rodovia: 'MS-040',
            status: 'interditado | atencao | normal',
            motivo: 'Motivo encontrado com base nas notícias/boletins.',
            desvio_sugerido: 'Rota alternativa sugerida ou null',
            atualizado_em: 'Data mencionada na notícia ou null',
          },
        ],
        disclaimer: 'Aviso breve recomendando conferir PRF (191) e Waze/Google Maps antes de sair.',
      }),
    ]
      .filter((line): line is string => line !== null)
      .join('\n')

    const ai = new GoogleGenAI({ apiKey })
    let lastError: unknown = null
    let rawAnswer = ''
    let groundingSources: RouteConditionSource[] = []
    let searchQueries: string[] = []

    for (const model of MODEL_FALLBACKS) {
      try {
        // IMPORTANTE: não combinar responseSchema com googleSearch na mesma requisição.
        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text: promptText }] }],
            config: {
              temperature: 0.1,
              tools: [{ googleSearch: {} }],
            },
          }),
        )

        rawAnswer = response.text || ''
        const meta = parseGroundingMetadata(response.candidates?.[0])
        groundingSources = meta.sources
        searchQueries = meta.searchQueries
        lastError = null
        break
      } catch (err) {
        lastError = err
        console.error('[verificar-rota-viagem]', model, err)
        if (isNonRetryableGeminiAuthError(err)) {
          break
        }
      }
    }

    const climaParadas = await weatherPromise

    if (lastError) {
      throw createError({
        statusCode: 502,
        statusMessage: 'ROUTE_CHECK_ERROR',
        message: extractReadableError(lastError),
      })
    }

    const sanitized = sanitizeRouteConditionsPayload(rawAnswer)
    const report: TripRouteConditionsReport = {
      checked_at: new Date().toISOString(),
      scope_key: scopeKey,
      scope_label: scopeLabel,
      overall_status: sanitized.overall_status,
      resumo: sanitized.resumo,
      trechos: sanitized.trechos,
      clima_paradas: climaParadas,
      sources: groundingSources,
      search_queries: searchQueries,
      disclaimer:
        sanitized.disclaimer ??
        'Condições de rodovias mudam rapidamente em períodos de chuva. Confirme sempre pela PRF (191), Agesul/DER e Google Maps/Waze antes de sair.',
    }

    return {
      report,
      extractedWaypoints,
    }
  },
)

