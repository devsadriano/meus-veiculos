import { GoogleGenAI, Type } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'
import { sanitizeAiTripPlan, type AiTripPlanResult } from '~/utils/tripAiPlan'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

interface VehicleContextInput {
  apelido?: string | null
  marca?: string | null
  modelo?: string | null
  tipo?: string | null
  capacidadeTanqueLitros?: number | null
  reservaLitros?: number | null
  combustiveisAceitos?: string[] | null
  mediaKmPorL?: number | null
  autonomySafeKm?: number | null
  autonomiaSeguraKm?: number | null
}

interface PlanTripRequestBody {
  prompt?: string
  dias?: number | null
  estilo?: string | null
  vehicleContext?: VehicleContextInput | null
}

interface GeminiModelAttempt {
  model: string
  thinkingConfig?: { thinkingBudget: number }
}

const PLANNER_MODEL_ATTEMPTS: GeminiModelAttempt[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.5-flash', thinkingConfig: { thinkingBudget: 0 } },
]

function extractReadableGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Falha ao montar roteiro com Gemini Flash.'
  let msg = raw.trim()

  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string } }
    if (parsed?.error?.message) {
      msg = parsed.error.message.trim()
    }
  } catch {
    // Mantém mensagem bruta caso não seja JSON serializado
  }

  const lower = msg.toLowerCase()
  if (lower.includes('api key not valid') || lower.includes('permission denied')) {
    return 'Chave da API Gemini inválida ou sem permissão.'
  }
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'Limite de uso da API Gemini atingido temporariamente. Tente novamente em instantes.'
  }
  if (lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return 'Serviço Gemini temporariamente sobrecarregado. Tente novamente em instantes.'
  }

  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg
}

function stripJsonCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
}

export default defineEventHandler(async (event): Promise<AiTripPlanResult> => {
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

  const body = await readBody<PlanTripRequestBody>(event)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''

  if (prompt.length < 8) {
    throw createError({
      statusCode: 400,
      statusMessage: 'INVALID_PROMPT',
      message: 'Descreva a rota desejada com pelo menos 8 caracteres (origem, destino e preferências).',
    })
  }

  if (prompt.length > 1500) {
    throw createError({
      statusCode: 400,
      statusMessage: 'PROMPT_TOO_LONG',
      message: 'A descrição da rota excede o limite de 1.500 caracteres.',
    })
  }

  await enforceAiQuota(event, 'assistente')

  const vc = body?.vehicleContext
  const diasSolicitados =
    typeof body?.dias === 'number' && Number.isFinite(body.dias) && body.dias >= 1
      ? Math.min(30, Math.round(body.dias))
      : null
  const estilo =
    typeof body?.estilo === 'string' && body.estilo.trim() ? body.estilo.trim().slice(0, 60) : null

  const autonomiaSegura =
    typeof vc?.autonomiaSeguraKm === 'number' && Number.isFinite(vc.autonomiaSeguraKm)
      ? Math.round(vc.autonomiaSeguraKm)
      : typeof vc?.autonomySafeKm === 'number' && Number.isFinite(vc.autonomySafeKm)
        ? Math.round(vc.autonomySafeKm)
        : null

  const vehicleLines: string[] = []
  if (vc) {
    if (vc.apelido || vc.marca || vc.modelo) {
      vehicleLines.push(
        `Veículo: ${[vc.apelido, vc.marca, vc.modelo].filter(Boolean).join(' · ')} (${vc.tipo === 'carro' ? 'carro' : 'moto'})`,
      )
    }
    if (typeof vc.capacidadeTanqueLitros === 'number' && Number.isFinite(vc.capacidadeTanqueLitros)) {
      const reservaTxt =
        typeof vc.reservaLitros === 'number' && Number.isFinite(vc.reservaLitros)
          ? ` (reserva ~${vc.reservaLitros} L)`
          : ''
      vehicleLines.push(`Tanque: ${vc.capacidadeTanqueLitros} L${reservaTxt}`)
    }
    if (typeof vc.mediaKmPorL === 'number' && Number.isFinite(vc.mediaKmPorL)) {
      vehicleLines.push(`Média histórica: ${vc.mediaKmPorL.toFixed(1)} km/L`)
    }
    if (autonomiaSegura && autonomiaSegura > 0) {
      vehicleLines.push(`Autonomia segura antes da reserva: ~${autonomiaSegura} km`)
    }
    if (Array.isArray(vc.combustiveisAceitos) && vc.combustiveisAceitos.length > 0) {
      vehicleLines.push(`Combustíveis aceitos: ${vc.combustiveisAceitos.join(', ')}`)
    }
  }

  const systemInstruction = [
    'Você é um planejador especialista em roteiros rodoviários e mototurismo no Brasil para o app Meus Veículos.',
    'Responda SEMPRE em português do Brasil, em JSON estrito seguindo o schema.',
    'Regras para montar a viagem:',
    '- Crie um título curto e claro para a viagem, identifique origem e destino final, e estime km_estimado total realista.',
    '- Distribua as paradas cronologicamente usando dia_numero (1, 2, 3...).',
    '- Comece o Dia 1 com uma parada tipo "saida" e km_previsto = 0.',
    '- Termine o último dia com uma parada tipo "chegada" e km_previsto próximo ao km_estimado total.',
    '- Se o veículo tiver autonomia segura informada (ou tanque pequeno), insira paradas intermediárias do tipo "abastecimento" antes que qualquer trecho ultrapasse essa autonomia segura.',
    '- Preencha local_busca com cidade/ponto pesquisável no Google Maps e Waze (ex.: "Maringá, PR", "Rota da Serpente, Capão Bonito, SP").',
    '- Em cada parada, use observacoes curtas e úteis (rodovia, dica de posto, mirante, pernoite).',
    '- Gere um checklist prático de 5 a 10 itens adequado ao tipo do veículo (moto ou carro) e às condições do roteiro.',
    '- Em observacoes gerais da viagem, dê dicas breves de estrada/combustível e registre que quilometragens e postos são estimados e devem ser conferidos no GPS.',
  ].join('\n')

  const userMessage = [
    `Pedido do usuário:\n${prompt}`,
    diasSolicitados ? `Quantidade de dias desejada: ${diasSolicitados} dia(s).` : 'Duração: defina automaticamente conforme a distância.',
    estilo ? `Estilo do roteiro: ${estilo}.` : null,
    vehicleLines.length > 0 ? `Dados do veículo ativo:\n${vehicleLines.join('\n')}` : null,
  ]
    .filter(Boolean)
    .join('\n\n')

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      titulo: { type: Type.STRING },
      origem: { type: Type.STRING, nullable: true },
      destino: { type: Type.STRING, nullable: true },
      km_estimado: { type: Type.INTEGER, nullable: true },
      observacoes: { type: Type.STRING, nullable: true },
      paradas: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dia_numero: { type: Type.INTEGER },
            titulo: { type: Type.STRING },
            tipo: {
              type: Type.STRING,
              enum: [
                'saida',
                'abastecimento',
                'descanso',
                'ponto_turistico',
                'pedagio',
                'hospedagem',
                'parada',
                'chegada',
              ],
            },
            km_previsto: { type: Type.INTEGER, nullable: true },
            local_busca: { type: Type.STRING, nullable: true },
            observacoes: { type: Type.STRING, nullable: true },
          },
          required: ['dia_numero', 'titulo', 'tipo', 'km_previsto', 'local_busca', 'observacoes'],
        },
      },
      checklist: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            categoria: {
              type: Type.STRING,
              enum: ['moto_veiculo', 'documentos', 'seguranca', 'bagagem', 'geral'],
            },
            titulo: { type: Type.STRING },
          },
          required: ['categoria', 'titulo'],
        },
      },
    },
    required: ['titulo', 'origem', 'destino', 'km_estimado', 'observacoes', 'paradas', 'checklist'],
  }

  const ai = new GoogleGenAI({ apiKey })
  let lastError: unknown = null

  for (const attempt of PLANNER_MODEL_ATTEMPTS) {
    try {
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: attempt.model,
          contents: [{ role: 'user', parts: [{ text: userMessage }] }],
          config: {
            systemInstruction,
            temperature: 0.35,
            maxOutputTokens: 2500,
            ...(attempt.thinkingConfig ? { thinkingConfig: attempt.thinkingConfig } : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      )

      const rawText = stripJsonCodeFences(response.text || '{}')
      const parsed = JSON.parse(rawText) as unknown
      return sanitizeAiTripPlan(parsed)
    } catch (err) {
      lastError = err
      console.error('[planejar-viagem]', attempt.model, err)
      if (isNonRetryableGeminiAuthError(err)) {
        break
      }
    }
  }

  throw createError({
    statusCode: 502,
    statusMessage: 'AI_TRIP_PLAN_ERROR',
    message: extractReadableGeminiError(lastError),
  })
})

