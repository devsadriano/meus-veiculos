import { describe, expect, it, vi } from 'vitest'

vi.mock('#supabase/server', () => ({
  serverSupabaseClient: vi.fn(),
}))

import {
  callGeminiWithRetry,
  isNonRetryableGeminiAuthError,
  isRetryableGeminiError,
  mapQuotaDenialToHttpError,
} from '../server/utils/geminiGuard'

describe('isNonRetryableGeminiAuthError', () => {
  it('identifica status 401/403 e erros de chave inválida', () => {
    expect(isNonRetryableGeminiAuthError({ status: 401 })).toBe(true)
    expect(isNonRetryableGeminiAuthError({ status: 403 })).toBe(true)
    expect(isNonRetryableGeminiAuthError(new Error('API key not valid'))).toBe(true)
    expect(isNonRetryableGeminiAuthError({ status: 503 })).toBe(false)
  })
})

describe('isRetryableGeminiError', () => {
  it('identifica erros transitórios 503, 429, 504 e mensagens de sobrecarga', () => {
    expect(isRetryableGeminiError({ status: 503 })).toBe(true)
    expect(isRetryableGeminiError({ status: 429 })).toBe(true)
    expect(isRetryableGeminiError({ status: 504 })).toBe(true)
    expect(isRetryableGeminiError(new Error('Service temporarily unavailable'))).toBe(true)
    expect(isRetryableGeminiError(new Error('RESOURCE_EXHAUSTED'))).toBe(true)
    expect(isRetryableGeminiError({ status: 400 })).toBe(false)
    expect(isRetryableGeminiError({ status: 401 })).toBe(false)
  })
})

describe('callGeminiWithRetry', () => {
  it('faz retry em erro 503 e resolve na tentativa seguinte', async () => {
    let attempts = 0
    const delays: number[] = []

    const result = await callGeminiWithRetry(
      async () => {
        attempts += 1
        if (attempts < 3) {
          const err = new Error('503 high demand') as Error & { status?: number }
          err.status = 503
          throw err
        }
        return 'ok'
      },
      {
        maxRetries: 2,
        baseDelayMs: 100,
        sleepFn: async (ms) => {
          delays.push(ms)
        },
      },
    )

    expect(result).toBe('ok')
    expect(attempts).toBe(3)
    expect(delays).toEqual([100, 200])
  })

  it('não faz retry quando erro não é transitório (ex.: 400 ou 401)', async () => {
    let attempts = 0
    await expect(
      callGeminiWithRetry(
        async () => {
          attempts += 1
          const err = new Error('Bad Request') as Error & { status?: number }
          err.status = 400
          throw err
        },
        {
          maxRetries: 2,
          sleepFn: async () => {},
        },
      ),
    ).rejects.toThrow('Bad Request')

    expect(attempts).toBe(1)
  })
})

describe('mapQuotaDenialToHttpError', () => {
  it('mapeia account_deactivated para 403 e limites para 429 com mensagens claras', () => {
    const deactivated = mapQuotaDenialToHttpError(
      { allowed: false, reason: 'account_deactivated' },
      'ocr',
    )
    expect(deactivated.statusCode).toBe(403)
    expect(deactivated.statusMessage).toBe('ACCOUNT_DEACTIVATED')

    const burst = mapQuotaDenialToHttpError(
      { allowed: false, reason: 'burst_limit', burst_limit: 5, retry_after_seconds: 60 },
      'ocr',
    )
    expect(burst.statusCode).toBe(429)
    expect(burst.statusMessage).toBe('AI_RATE_LIMIT')

    const daily = mapQuotaDenialToHttpError(
      {
        allowed: false,
        reason: 'daily_user_limit',
        plano: 'free',
        used_today: 5,
        daily_limit: 5,
      },
      'ocr',
    )
    expect(daily.statusCode).toBe(429)
    expect(daily.statusMessage).toBe('AI_DAILY_LIMIT')
    expect(daily.message).toContain('5/5')
    expect(daily.message).toContain('OCR por foto')

    const globalLimit = mapQuotaDenialToHttpError(
      { allowed: false, reason: 'daily_global_limit' },
      'assistente',
    )
    expect(globalLimit.statusCode).toBe(429)
    expect(globalLimit.statusMessage).toBe('AI_GLOBAL_LIMIT')
  })
})
