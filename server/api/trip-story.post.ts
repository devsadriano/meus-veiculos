import { GoogleGenAI } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'
import type { TripStoryAiPayload, TripStoryStyle } from '~/utils/tripStory'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

const MODEL_ATTEMPTS = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.5-flash', thinkingConfig: { thinkingBudget: 0 } },
] as const

const STYLE_INSTRUCTIONS: Record<TripStoryStyle, string> = {
  diario:
    'Escreva um Diário de Estrada envolvente, em primeira pessoa (ou tom de relato de viagem), organizado cronologicamente por dia. Valorize os relatos reais, paisagens e sensações registradas pelo viajante, encerrando com os números reais da jornada.',
  roteiro:
    'Escreva um Roteiro & Dicas prático e direto em português do Brasil, ideal para outros motociclistas/motoristas seguirem a mesma viagem: resuma cada dia, destaque paradas, quilometragens, consumo e dicas vindas dos relatos e observações reais.',
  social:
    'Escreva uma legenda vibrante e resumida (máximo 3 a 4 parágrafos curtos) pronta para compartilhar no WhatsApp ou Instagram, com emojis moderados e os números principais reais da viagem.',
}

function normalizeStyle(raw: unknown): TripStoryStyle {
  if (raw === 'roteiro' || raw === 'social') {
    return raw
  }
  return 'diario'
}

export default defineEventHandler(async (event): Promise<{ story: string; style: TripStoryStyle }> => {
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

  const body = await readBody<Partial<TripStoryAiPayload>>(event)
  if (!body || !body.trip || !body.trip.titulo) {
    throw createError({
      statusCode: 400,
      statusMessage: 'INVALID_PAYLOAD',
      message: 'Dados da viagem insuficientes para gerar a história.',
    })
  }

  const style = normalizeStyle(body.style)
  await enforceAiQuota(event, 'assistente')

  const ai = new GoogleGenAI({ apiKey })
  const systemInstruction = [
    'Você é um editor especializado em diários de bordo e mototurismo no Brasil.',
    'Regras OBRIGATÓRIAS:',
    '- Escreva sempre em português do Brasil natural e bem formatado (sem markdown excessivo como ## ou tabelas).',
    '- Use APENAS os fatos, paradas, relatos, datas, quilometragens, consumo e valores presentes no JSON recebido.',
    '- NUNCA invente paradas, climas, ocorrências, nomes de hotéis ou gastos que não estejam no JSON.',
    '- Quando um dia tiver apenas observações de planejamento (sem check-in/relato ainda), deixe claro que faz parte do trajeto registrado.',
    STYLE_INSTRUCTIONS[style],
  ].join('\n')

  const userContent = JSON.stringify(body)
  let lastError: unknown = null

  for (const attempt of MODEL_ATTEMPTS) {
    try {
      const response = await callGeminiWithRetry(
        () =>
          ai.models.generateContent({
            model: attempt.model,
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            config: {
              systemInstruction,
              temperature: style === 'roteiro' ? 0.35 : 0.65,
              maxOutputTokens: 1600,
              ...('thinkingConfig' in attempt ? { thinkingConfig: attempt.thinkingConfig } : {}),
            },
          }),
        { maxRetries: 1, baseDelayMs: 600 },
      )

      const story = (response.text ?? '').trim()
      if (story) {
        return { story, style }
      }
      lastError = new Error('Resposta vazia da IA.')
    } catch (err) {
      lastError = err
      if (isNonRetryableGeminiAuthError(err)) {
        break
      }
    }
  }

  throw createError({
    statusCode: 502,
    statusMessage: 'AI_STORY_FAILED',
    message:
      lastError instanceof Error
        ? `Não foi possível gerar a história agora: ${lastError.message}`
        : 'Não foi possível gerar a história da viagem agora.',
  })
})

