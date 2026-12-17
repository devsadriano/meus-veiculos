import { describe, expect, it } from 'vitest'
import {
  SUPPORT_TIERS,
  buildPixPayload,
  buildSupportWhatsappUrl,
  computeCrc16Ccitt,
  computeProDaysRemaining,
  formatBrlCurrencyInput,
} from '../app/utils/pixPayload'

describe('pixPayload', () => {
  it('expõe os 4 planos equilibrados da Opção A com selo Apoiador Oficial a partir de R$ 19', () => {
    expect(SUPPORT_TIERS.map((t) => t.amount)).toEqual([5, 10, 19, 35])
    expect(SUPPORT_TIERS[1]?.proDays).toBe(30)
    expect(SUPPORT_TIERS[2]?.proDays).toBe(90)
    expect(SUPPORT_TIERS[2]?.grantsOfficialBadge).toBe(true)
    expect(SUPPORT_TIERS[3]?.proDays).toBe(365)
    expect(SUPPORT_TIERS[3]?.grantsOfficialBadge).toBe(true)
  })

  it('gera BR Code Pix válido com CRC16-CCITT, valor e sanitização de acentos', () => {
    const code = buildPixPayload({
      pixKey: '123e4567-e89b-12d3-a456-426614174000',
      merchantName: 'João André Silva',
      merchantCity: 'São Paulo',
      amount: 19,
      txid: 'MEUSVEICULOS',
      description: 'Apoiador Oficial',
    })

    expect(code).toMatch(/^000201/)
    expect(code).toContain('br.gov.bcb.pix')
    expect(code).toContain('540519.00')
    expect(code).toContain('5916Joao Andre Silva')
    expect(code).toContain('6009Sao Paulo')
    expect(code).toMatch(/6304[0-9A-F]{4}$/)

    const bodyWithoutCrc = code.slice(0, -4)
    const crc = code.slice(-4)
    expect(computeCrc16Ccitt(bodyWithoutCrc)).toBe(crc)
  })

  it('gera BR Code compatível com txid de reserva/cofrinho e valor preenchido', () => {
    const exactWithoutAmount = buildPixPayload({
      pixKey: '00000000-0000-4000-8000-000000000000',
      merchantName: 'Titular Exemplo',
      merchantCity: 'Campo Grande MS',
      txid: 'RESERVE1234567890ab',
      amount: null,
    })

    expect(exactWithoutAmount).toContain('013600000000-0000-4000-8000-000000000000')
    expect(exactWithoutAmount).toContain('6015Campo Grande MS')
    expect(exactWithoutAmount).toContain('62230519RESERVE1234567890ab')
    expect(computeCrc16Ccitt(exactWithoutAmount.slice(0, -4))).toBe(exactWithoutAmount.slice(-4))

    const withAmount = buildPixPayload({
      pixKey: '00000000-0000-4000-8000-000000000000',
      merchantName: 'Titular Exemplo',
      merchantCity: 'Campo Grande MS',
      txid: 'RESERVE1234567890ab',
      amount: 19,
    })
    expect(withAmount).toContain('540519.00')
    expect(withAmount).toContain('0519RESERVE1234567890ab')
    expect(computeCrc16Ccitt(withAmount.slice(0, -4))).toBe(withAmount.slice(-4))
  })

  it('retorna string vazia quando chave Pix estiver ausente e omite valor quando null', () => {
    expect(
      buildPixPayload({
        pixKey: '   ',
        merchantName: 'Teste',
        merchantCity: 'Brasil',
        amount: 10,
      }),
    ).toBe('')

    const noAmount = buildPixPayload({
      pixKey: 'chave@pix.com',
      merchantName: 'Teste',
      merchantCity: 'Brasil',
      amount: null,
    })
    expect(noAmount).not.toContain('530398654')
  })

  it('monta link de WhatsApp normalizando DDI 55 e incluindo e-mail da conta', () => {
    const url = buildSupportWhatsappUrl({
      phone: '(11) 99999-8888',
      userName: 'Maria',
      userEmail: 'maria@exemplo.com',
      amount: 19,
      tierTitle: 'Apoiador Oficial',
    })
    expect(url).toContain('https://wa.me/5511999998888?text=')
    expect(decodeURIComponent(url ?? '')).toContain('R$ 19,00')
    expect(decodeURIComponent(url ?? '')).toContain('maria@exemplo.com')
    expect(
      buildSupportWhatsappUrl({
        phone: '123',
        amount: 10,
        tierTitle: 'Teste',
      }),
    ).toBeNull()
  })

  it('calcula corretamente os dias restantes de pro_ate', () => {
    const now = new Date('2026-12-17T12:00:00Z')
    expect(computeProDaysRemaining('2026-12-22T23:59:00Z', now)).toBe(5)
    expect(computeProDaysRemaining('2026-12-16T00:00:00Z', now)).toBe(-1)
    expect(computeProDaysRemaining(null, now)).toBeNull()
  })

  it('formata digitação em centavos para máscara monetária em reais', () => {
    expect(formatBrlCurrencyInput('')).toEqual({ formatted: '', amount: 0 })
    expect(formatBrlCurrencyInput('000')).toEqual({ formatted: '', amount: 0 })
    expect(formatBrlCurrencyInput('3')).toEqual({ formatted: '0,03', amount: 0.03 })
    expect(formatBrlCurrencyInput('3000')).toEqual({ formatted: '30,00', amount: 30 })
    expect(formatBrlCurrencyInput('R$ 1.250,50')).toEqual({
      formatted: '1.250,50',
      amount: 1250.5,
    })
    expect(formatBrlCurrencyInput('9999999999')).toEqual({
      formatted: '999.999,99',
      amount: 999999.99,
    })
  })
})

