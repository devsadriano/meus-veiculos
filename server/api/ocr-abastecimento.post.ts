import { GoogleGenAI, Type } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'

interface OcrRequestBody {
  bombaBase64?: string | null
  painelBase64?: string | null
  bombaMimeType?: string
  painelMimeType?: string
}

export interface OcrFuelResult {
  litros: number | null
  preco_litro: number | null
  valor_pago: number | null
  odo_km: number | null
  pressao_dianteiro: number | null
  pressao_traseiro: number | null
}

const MAX_BASE64_LENGTH = 5_500_000

function stripDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',')
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1)
  }
  return raw.trim()
}

function sanitizeOptionalNumber(value: unknown, integer = false): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  return integer ? Math.round(value) : value
}

export default defineEventHandler(async (event): Promise<OcrFuelResult> => {
  const user = await serverSupabaseUser(event)
  if (!user?.sub) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Usuário não autenticado.',
    })
  }

  const config = useRuntimeConfig(event)
  const apiKey = config.geminiApiKey
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'GEMINI_API_KEY não configurada no servidor.',
    })
  }

  const body = await readBody<OcrRequestBody>(event)
  const bombaRaw = typeof body?.bombaBase64 === 'string' ? stripDataUrlPrefix(body.bombaBase64) : ''
  const painelRaw = typeof body?.painelBase64 === 'string' ? stripDataUrlPrefix(body.painelBase64) : ''

  if (!bombaRaw && !painelRaw) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Envie ao menos uma imagem (bomba ou painel).',
    })
  }

  if (bombaRaw.length > MAX_BASE64_LENGTH || painelRaw.length > MAX_BASE64_LENGTH) {
    throw createError({
      statusCode: 413,
      statusMessage: 'Imagem excede o limite permitido após compressão.',
    })
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: [
        'Extraia exclusivamente os valores numéricos visíveis nas fotos deste abastecimento.',
        'Regras estritas:',
        '- Não faça cálculos nem estime valores ausentes; se algum campo não estiver visível ou legível, retorne null.',
        '- Na foto da bomba: extraia litros, preco_litro (preço por litro) e valor_pago (total em reais).',
        '- Na foto do painel: extraia o odômetro total em odo_km (apenas número inteiro em km; ignore Trip A, Trip B ou parciais).',
        '- Se o painel exibir TPMS (pressão dos pneus em psi), extraia pressao_dianteiro e pressao_traseiro; caso contrário retorne null.',
      ].join('\n'),
    },
  ]

  if (bombaRaw) {
    parts.push({ text: 'Foto 1: Bomba de combustível' })
    parts.push({
      inlineData: {
        mimeType: body?.bombaMimeType || 'image/jpeg',
        data: bombaRaw,
      },
    })
  }

  if (painelRaw) {
    parts.push({ text: 'Foto 2: Painel do veículo' })
    parts.push({
      inlineData: {
        mimeType: body?.painelMimeType || 'image/jpeg',
        data: painelRaw,
      },
    })
  }

  const ai = new GoogleGenAI({ apiKey })

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }],
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            litros: { type: Type.NUMBER, nullable: true },
            preco_litro: { type: Type.NUMBER, nullable: true },
            valor_pago: { type: Type.NUMBER, nullable: true },
            odo_km: { type: Type.INTEGER, nullable: true },
            pressao_dianteiro: { type: Type.NUMBER, nullable: true },
            pressao_traseiro: { type: Type.NUMBER, nullable: true },
          },
          required: [
            'litros',
            'preco_litro',
            'valor_pago',
            'odo_km',
            'pressao_dianteiro',
            'pressao_traseiro',
          ],
        },
      },
    })

    const rawText = response.text?.trim() || '{}'
    const parsed = JSON.parse(rawText) as Record<string, unknown>

    return {
      litros: sanitizeOptionalNumber(parsed.litros),
      preco_litro: sanitizeOptionalNumber(parsed.preco_litro),
      valor_pago: sanitizeOptionalNumber(parsed.valor_pago),
      odo_km: sanitizeOptionalNumber(parsed.odo_km, true),
      pressao_dianteiro: sanitizeOptionalNumber(parsed.pressao_dianteiro),
      pressao_traseiro: sanitizeOptionalNumber(parsed.pressao_traseiro),
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao processar OCR com Gemini Flash.'
    throw createError({
      statusCode: 502,
      statusMessage: message,
    })
  }
})

