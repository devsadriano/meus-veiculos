import type { H3Event } from 'h3'
import { serverSupabaseClient } from '#supabase/server'
import type { Database } from '~/types/database.types'

export type AiUsageKind = 'ocr' | 'assistente'

export interface AiQuotaRpcResult {
  allowed: boolean
  reason: string
  plano?: string
  used_today?: number
  daily_limit?: number
  remaining_today?: number
  burst_limit?: number
  retry_after_seconds?: number
}

export function isNonRetryableGeminiAuthError(err: unknown): boolean {
  const status = (err as { status?: number })?.status
  if (status === 401 || status === 403) {
    return true
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : ''
  return msg.includes('api key not valid') || msg.includes('api_key_invalid')
}

export function isRetryableGeminiError(err: unknown): boolean {
  if (isNonRetryableGeminiAuthError(err)) {
    return false
  }
  const status = (err as { status?: number })?.status
  if (status === 429 || status === 503 || status === 504) {
    return true
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : ''
  return (
    msg.includes('resource_exhausted') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('high demand') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('rate limit') ||
    msg.includes('deadline exceeded') ||
    msg.includes('503') ||
    msg.includes('429')
  )
}

export async function callGeminiWithRetry<T>(
  fn: () => Promise<T>,
  options?: {
    maxRetries?: number
    baseDelayMs?: number
    sleepFn?: (ms: number) => Promise<void>
  },
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2
  const baseDelayMs = options?.baseDelayMs ?? 800
  const sleep =
    options?.sleepFn ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  let lastError: unknown = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      if (!isRetryableGeminiError(err) || attempt === maxRetries) {
        throw err
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt)
      await sleep(delayMs)
    }
  }

  throw lastError
}

export function mapQuotaDenialToHttpError(
  result: AiQuotaRpcResult,
  tipo: AiUsageKind,
): {
  statusCode: number
  statusMessage: string
  message: string
  data?: Record<string, unknown>
} {
  const featureLabel = tipo === 'ocr' ? 'OCR por foto' : 'Assistente IA'

  switch (result.reason) {
    case 'account_deactivated':
      return {
        statusCode: 403,
        statusMessage: 'ACCOUNT_DEACTIVATED',
        message: 'Sua conta está desativada.',
      }
    case 'burst_limit':
      return {
        statusCode: 429,
        statusMessage: 'AI_RATE_LIMIT',
        message: 'Muitas solicitações seguidas. Aguarde cerca de 1 minuto e tente novamente.',
        data: {
          retryAfter: result.retry_after_seconds ?? 60,
          burstLimit: result.burst_limit,
        },
      }
    case 'daily_user_limit':
      return {
        statusCode: 429,
        statusMessage: 'AI_DAILY_LIMIT',
        message: `Você atingiu o limite diário do ${featureLabel} (${result.used_today ?? 0}/${result.daily_limit ?? 0} no plano ${String(result.plano ?? 'free').toUpperCase()}). O registro manual e offline continua liberado.`,
        data: {
          retryAfter: result.retry_after_seconds ?? 3600,
          usedToday: result.used_today,
          dailyLimit: result.daily_limit,
          plano: result.plano,
        },
      }
    case 'daily_global_limit':
      return {
        statusCode: 429,
        statusMessage: 'AI_GLOBAL_LIMIT',
        message:
          'A cota diária global de IA da plataforma foi atingida hoje. O registro manual continua funcionando normalmente.',
        data: {
          retryAfter: result.retry_after_seconds ?? 3600,
        },
      }
    default:
      return {
        statusCode: 403,
        statusMessage: 'AI_QUOTA_DENIED',
        message: 'Não foi possível validar sua cota de IA no momento.',
      }
  }
}

function isMissingQuotaRpcError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }
  const obj = err as { code?: string; message?: string; details?: string }
  if (obj.code === '42883' || obj.code === 'PGRST202') {
    return true
  }
  const text = `${obj.message ?? ''} ${obj.details ?? ''}`.toLowerCase()
  return text.includes('consume_ai_quota') && text.includes('does not exist')
}

export async function enforceAiQuota(
  event: H3Event,
  tipo: AiUsageKind,
): Promise<AiQuotaRpcResult | null> {
  const supabase = await serverSupabaseClient<Database>(event)
  const { data, error } = await supabase.rpc('consume_ai_quota', { p_tipo: tipo })

  if (error) {
    if (isMissingQuotaRpcError(error)) {
      const { data: perfil } = await supabase
        .from('perfis')
        .select('status')
        .maybeSingle()

      if (perfil?.status === 'desativada') {
        throw createError({
          statusCode: 403,
          statusMessage: 'ACCOUNT_DEACTIVATED',
          message: 'Sua conta está desativada.',
        })
      }
      return null
    }
    throw error
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null
  }

  const parsed = data as unknown as AiQuotaRpcResult
  if (!parsed.allowed) {
    throw createError(mapQuotaDenialToHttpError(parsed, tipo))
  }

  return parsed
}

