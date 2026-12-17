import { diffDaysIso } from './maintenanceCalculations'

export interface SupportTier {
  id: string
  amount: number
  title: string
  subtitle: string
  benefit: string
  proDays: number
  grantsOfficialBadge: boolean
  highlighted?: boolean
}

export const SUPPORT_TIERS: readonly SupportTier[] = [
  {
    id: 'incentivo',
    amount: 5,
    title: 'Incentivo à IA',
    subtitle: 'Contribuição pontual',
    benefit: 'Ajuda a cobrir créditos de IA e servidores para manter o app livre de anúncios.',
    proDays: 0,
    grantsOfficialBadge: false,
  },
  {
    id: 'mensal',
    amount: 10,
    title: 'Apoiador Mensal',
    subtitle: '30 dias de Plano Pro',
    benefit: 'Libera 40 leituras de foto/dia e 60 perguntas ao Assistente IA/dia por 30 dias.',
    proDays: 30,
    grantsOfficialBadge: false,
  },
  {
    id: 'oficial',
    amount: 19,
    title: 'Apoiador Oficial',
    subtitle: '3 meses de Plano Pro + Selo',
    benefit:
      'Libera 90 dias de Plano Pro (8x mais OCR e 6x mais Assistente) + Selo Apoiador Oficial.',
    proDays: 90,
    grantsOfficialBadge: true,
    highlighted: true,
  },
  {
    id: 'anual',
    amount: 35,
    title: 'Impulsionador Anual',
    subtitle: '1 ano de Plano Pro + Selo',
    benefit:
      'Libera 365 dias de Plano Pro (menos de R$ 3/mês) + Selo Apoiador Oficial na sua conta.',
    proDays: 365,
    grantsOfficialBadge: true,
  },
]

function sanitizeAsciiText(raw: string, maxLen: number): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .,/-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, maxLen)
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0')
  return `${id}${len}${value}`
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function buildPixPayload(params: {
  pixKey: string
  merchantName: string
  merchantCity: string
  amount?: number | null
  txid?: string
  description?: string
}): string {
  const key = params.pixKey.trim()
  if (!key) {
    return ''
  }

  const name = sanitizeAsciiText(params.merchantName || 'MEUS VEICULOS', 25) || 'MEUS VEICULOS'
  const city = sanitizeAsciiText(params.merchantCity || 'BRASIL', 15) || 'BRASIL'
  const txid = sanitizeAsciiText(params.txid || 'MEUSVEICULOS', 25).replace(/\s+/g, '') || '***'

  const maiParts = [tlv('00', 'br.gov.bcb.pix'), tlv('01', key.slice(0, 77))]
  if (params.description) {
    const desc = sanitizeAsciiText(params.description, 40)
    if (desc) {
      maiParts.push(tlv('02', desc))
    }
  }

  const fields = [
    tlv('00', '01'),
    tlv('26', maiParts.join('')),
    tlv('52', '0000'),
    tlv('53', '986'),
  ]

  if (
    typeof params.amount === 'number' &&
    Number.isFinite(params.amount) &&
    params.amount >= 0.01
  ) {
    fields.push(tlv('54', params.amount.toFixed(2)))
  }

  fields.push(tlv('58', 'BR'))
  fields.push(tlv('59', name))
  fields.push(tlv('60', city))
  fields.push(tlv('62', tlv('05', txid)))

  const base = `${fields.join('')}6304`
  return `${base}${computeCrc16Ccitt(base)}`
}

export function buildSupportWhatsappUrl(params: {
  phone: string
  userName?: string | null
  userEmail?: string | null
  amount: number
  tierTitle: string
}): string | null {
  const digits = params.phone.replace(/\D/g, '')
  if (digits.length < 10) {
    return null
  }
  const normalizedPhone = digits.startsWith('55') ? digits : `55${digits}`
  const formattedAmount = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(params.amount)
  const identity = [params.userName?.trim(), params.userEmail?.trim()]
    .filter(Boolean)
    .join(' - ')

  const lines = [
    `Olá! Acabei de fazer um Pix de R$ ${formattedAmount} (${params.tierTitle}) para apoiar o Meus Veículos.`,
    identity ? `Minha conta: ${identity}` : null,
    'Segue o comprovante:',
  ].filter(Boolean)

  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(lines.join('\n'))}`
}

const brlInputNumberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Formata entrada digitada em centavos para máscara monetária pt-BR (ex.: "3000" -> "30,00").
 */
export function formatBrlCurrencyInput(raw: string): { formatted: string; amount: number } {
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  const cents = digits ? Number.parseInt(digits, 10) : 0
  if (!Number.isFinite(cents) || cents <= 0) {
    return { formatted: '', amount: 0 }
  }
  const amount = Math.round(cents) / 100
  return {
    formatted: brlInputNumberFormatter.format(amount),
    amount,
  }
}

export function computeProDaysRemaining(
  proAteIso: string | null | undefined,
  nowDate = new Date(),
): number | null {
  if (!proAteIso || typeof proAteIso !== 'string') {
    return null
  }
  const proDate = proAteIso.slice(0, 10)
  const todayIso = nowDate.toISOString().slice(0, 10)
  return diffDaysIso(todayIso, proDate)
}

