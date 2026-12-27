import { GoogleGenAI, Type } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'
import type { FuelType, PanelFuelGaugeLevel } from '~/utils/fuelCalculations'
import { sanitizeOcrImageRoles, type OcrImageRole } from '~/utils/fuelPhotos'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

interface OcrImageInput {
  base64: string
  mimeType?: string
}

interface OcrRequestBody {
  images?: OcrImageInput[] | null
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
  bateria_volts: number | null
  avg_painel: string | null
  nivel_tanque_painel: PanelFuelGaugeLevel
  tipo_combustivel: FuelType | null
  posto_nome: string | null
  image_roles: OcrImageRole[]
}

const MAX_BASE64_LENGTH = 5_500_000

interface GeminiModelAttempt {
  model: string
  thinkingConfig?: { thinkingBudget: number }
}

const OCR_MODEL_ATTEMPTS: GeminiModelAttempt[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.5-flash', thinkingConfig: { thinkingBudget: 0 } },
]

function extractReadableGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Falha ao processar OCR com Gemini Flash.'
  let msg = raw.trim()

  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string; status?: string; code?: number } }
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

function stripDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',')
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1)
  }
  return raw.trim()
}

const ALLOWED_OCR_FUELS: ReadonlySet<FuelType> = new Set([
  'gasolina_comum',
  'gasolina_aditivada',
  'gasolina_premium',
  'etanol',
])

function sanitizeOptionalNumber(value: unknown, integer = false): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  return integer ? Math.round(value) : value
}

function sanitizeOptionalFuelType(value: unknown): FuelType | null {
  if (typeof value !== 'string') {
    return null
  }
  const normalized = value.trim().toLowerCase()
  return ALLOWED_OCR_FUELS.has(normalized as FuelType) ? (normalized as FuelType) : null
}

function sanitizeOptionalStationName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned.toLowerCase() === 'null') {
    return null
  }
  return cleaned.length > 80 ? cleaned.slice(0, 80).trim() : cleaned
}

function sanitizeOptionalBatteryVolts(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 30) {
    return null
  }
  return Number(value.toFixed(1))
}

function sanitizeOptionalAvgPainel(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned.toLowerCase() === 'null') {
    return null
  }
  return cleaned.length > 30 ? cleaned.slice(0, 30).trim() : cleaned
}

function sanitizeOptionalTankLevel(value: unknown): PanelFuelGaugeLevel {
  if (typeof value !== 'string') {
    return null
  }
  const normalized = value.trim().toLowerCase()
  if (normalized === 'cheio' || normalized === 'incompleto') {
    return normalized
  }
  return null
}

export default defineEventHandler(async (event): Promise<OcrFuelResult> => {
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

  const body = await readBody<OcrRequestBody>(event)

  const normalizedImages: Array<{ base64: string; mimeType: string }> = []
  if (Array.isArray(body?.images) && body.images.length > 0) {
    for (const img of body.images.slice(0, 2)) {
      if (typeof img?.base64 === 'string') {
        const cleaned = stripDataUrlPrefix(img.base64)
        if (cleaned) {
          normalizedImages.push({
            base64: cleaned,
            mimeType: img.mimeType || 'image/jpeg',
          })
        }
      }
    }
  } else {
    const bombaRaw = typeof body?.bombaBase64 === 'string' ? stripDataUrlPrefix(body.bombaBase64) : ''
    const painelRaw = typeof body?.painelBase64 === 'string' ? stripDataUrlPrefix(body.painelBase64) : ''
    if (bombaRaw) {
      normalizedImages.push({
        base64: bombaRaw,
        mimeType: body?.bombaMimeType || 'image/jpeg',
      })
    }
    if (painelRaw) {
      normalizedImages.push({
        base64: painelRaw,
        mimeType: body?.painelMimeType || 'image/jpeg',
      })
    }
  }

  if (normalizedImages.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'MISSING_IMAGES',
      message: 'Envie ao menos uma imagem (bomba ou painel).',
    })
  }

  if (normalizedImages.some((img) => img.base64.length > MAX_BASE64_LENGTH)) {
    throw createError({
      statusCode: 413,
      statusMessage: 'PAYLOAD_TOO_LARGE',
      message: 'Imagem excede o limite permitido após compressão.',
    })
  }

  await enforceAiQuota(event, 'ocr')

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: [
        'Extraia exclusivamente os dados visíveis nas fotos deste abastecimento e identifique o que cada foto mostra.',
        'As imagens podem vir em qualquer ordem (apenas 1 imagem ou 2 imagens sem rótulo prévio).',
        'Regras estritas:',
        '- Não faça cálculos nem estime ou chute valores ausentes; se algum campo não estiver visível, legível ou estiver ambíguo, retorne null.',
        '- Classifique cada imagem na mesma ordem enviada em image_roles (Imagem 1, Imagem 2):',
        '  * "bomba": visor da bomba de combustível, bico ou cupom/nota de abastecimento.',
        '  * "painel": painel/cluster do veículo mostrando odômetro (e opcionalmente TPMS).',
        '  * "ambos": única foto onde bomba/cupom e painel aparecem juntos.',
        '  * "outro": imagem que não mostra bomba nem painel.',
        '- Na foto da bomba: extraia litros, preco_litro (preço por litro) e valor_pago (total em reais).',
        '- Na foto da bomba: identifique tipo_combustivel observando o visor ou bico efetivamente usado. Em bombas brasileiras com 2 ou mais visores de "PREÇO POR LITRO" lado a lado (por exemplo, um visor apagado/vazio e outro aceso mostrando o preço usado), identifique qual visor está aceso/preenchido com o preco_litro abastecido e leia a etiqueta, logo ou adesivo posicionado diretamente abaixo ou acima desse visor ativo. Mapeamento: "GC", "G Gasolina", "Gasolina", "Comum" (sem aditivada/premium) -> "gasolina_comum"; "GA", "Aditivada", "Grid", "V-Power", "DT Clean", "Maxx" -> "gasolina_aditivada"; "Podium", "G Podium", "GP", "Petrobras Podium", "Racing", "Octapro", "Premium", "102 Oct" -> "gasolina_premium"; "ET", "Etanol", "Álcool", "Hidratado" -> "etanol". Só retorne null se não houver nenhum rótulo visível ou se múltiplos visores de preço estiverem acesos ao mesmo tempo sem ficar claro qual foi usado.',
        '- Se o nome ou bandeira do posto estiver claramente visível (ex.: na bomba ou cupom), extraia posto_nome; caso contrário retorne null.',
        '- Na foto do painel: extraia o odômetro total em odo_km (apenas número inteiro em km; ignore Trip A, Trip B ou parciais).',
        '- Se o painel exibir TPMS (pressão dos pneus em psi), extraia pressao_dianteiro e pressao_traseiro; caso contrário retorne null.',
        '- Se o painel exibir tensão da bateria em volts (ex.: "Voltage 13.7V", "12.8V"), extraia o número em bateria_volts (ex.: 13.7); caso contrário retorne null.',
        '- Se o painel exibir consumo médio próprio (ex.: "AVG: 5.9L/100km" ou "AVG 18.4 km/L"), extraia o valor com unidade em avg_painel (ex.: "5.9 L/100km"); caso contrário retorne null.',
        '- Na foto do painel, observe o marcador de combustível (barras digitais ou ponteiro analógico). Se estiver claramente visível e aceso: retorne "cheio" apenas se todas as barras estiverem preenchidas ou o ponteiro estiver no topo/F; retorne "incompleto" apenas se faltarem 2 ou mais barras ou o ponteiro estiver claramente abaixo de 3/4. Se estiver apagado, ambíguo, não visível ou faltando apenas 1 barra, retorne null em nivel_tanque_painel.',
      ].join('\n'),
    },
  ]

  normalizedImages.forEach((img, idx) => {
    parts.push({ text: `Imagem ${idx + 1}` })
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64,
      },
    })
  })

  const ai = new GoogleGenAI({ apiKey })

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      litros: { type: Type.NUMBER, nullable: true },
      preco_litro: { type: Type.NUMBER, nullable: true },
      valor_pago: { type: Type.NUMBER, nullable: true },
      odo_km: { type: Type.INTEGER, nullable: true },
      pressao_dianteiro: { type: Type.NUMBER, nullable: true },
      pressao_traseiro: { type: Type.NUMBER, nullable: true },
      bateria_volts: { type: Type.NUMBER, nullable: true },
      avg_painel: { type: Type.STRING, nullable: true },
      nivel_tanque_painel: {
        type: Type.STRING,
        nullable: true,
        enum: ['cheio', 'incompleto'],
      },
      tipo_combustivel: {
        type: Type.STRING,
        nullable: true,
        enum: ['gasolina_comum', 'gasolina_aditivada', 'gasolina_premium', 'etanol'],
      },
      posto_nome: { type: Type.STRING, nullable: true },
      image_roles: {
        type: Type.ARRAY,
        items: {
          type: Type.STRING,
          enum: ['bomba', 'painel', 'ambos', 'outro'],
        },
      },
    },
    required: [
      'litros',
      'preco_litro',
      'valor_pago',
      'odo_km',
      'pressao_dianteiro',
      'pressao_traseiro',
      'bateria_volts',
      'avg_painel',
      'nivel_tanque_painel',
      'tipo_combustivel',
      'posto_nome',
      'image_roles',
    ],
  }

  let lastError: unknown = null

  for (const attempt of OCR_MODEL_ATTEMPTS) {
    try {
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: attempt.model,
          contents: [{ role: 'user', parts }],
          config: {
            temperature: 0,
            maxOutputTokens: 512,
            ...(attempt.thinkingConfig ? { thinkingConfig: attempt.thinkingConfig } : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      )

      const rawText = response.text?.trim() || '{}'
      const parsed = JSON.parse(rawText) as Record<string, unknown>

      return {
        litros: sanitizeOptionalNumber(parsed.litros),
        preco_litro: sanitizeOptionalNumber(parsed.preco_litro),
        valor_pago: sanitizeOptionalNumber(parsed.valor_pago),
        odo_km: sanitizeOptionalNumber(parsed.odo_km, true),
        pressao_dianteiro: sanitizeOptionalNumber(parsed.pressao_dianteiro),
        pressao_traseiro: sanitizeOptionalNumber(parsed.pressao_traseiro),
        bateria_volts: sanitizeOptionalBatteryVolts(parsed.bateria_volts),
        avg_painel: sanitizeOptionalAvgPainel(parsed.avg_painel),
        nivel_tanque_painel: sanitizeOptionalTankLevel(parsed.nivel_tanque_painel),
        tipo_combustivel: sanitizeOptionalFuelType(parsed.tipo_combustivel),
        posto_nome: sanitizeOptionalStationName(parsed.posto_nome),
        image_roles: sanitizeOcrImageRoles(parsed.image_roles, normalizedImages.length),
      }
    } catch (err) {
      lastError = err
      console.error('[ocr-abastecimento]', attempt.model, err)
      if (isNonRetryableGeminiAuthError(err)) {
        break
      }
    }
  }

  throw createError({
    statusCode: 502,
    statusMessage: 'OCR_UPSTREAM_ERROR',
    message: extractReadableGeminiError(lastError),
  })
})

