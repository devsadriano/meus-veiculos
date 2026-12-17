import { describe, expect, it } from 'vitest'
import {
  USER_MANUAL_FAQS,
  USER_MANUAL_META,
  USER_MANUAL_SECTIONS,
  filterManualSections,
} from '../app/utils/userManualContent'
import { generateUserManualPdfBytes } from '../app/utils/userManualPdf'

describe('userManualContent', () => {
  it('possui todos os 11 capítulos com ids únicos, passos e dicas', () => {
    expect(USER_MANUAL_SECTIONS).toHaveLength(11)
    const ids = new Set(USER_MANUAL_SECTIONS.map((s) => s.id))
    expect(ids.size).toBe(11)

    for (const sec of USER_MANUAL_SECTIONS) {
      expect(sec.title.length).toBeGreaterThan(3)
      expect(sec.steps.length).toBeGreaterThan(0)
      expect(sec.tips.length).toBeGreaterThan(0)
    }

    expect(USER_MANUAL_FAQS.length).toBeGreaterThanOrEqual(8)
    expect(USER_MANUAL_META.pdfFilename).toBe('Manual-Meus-Veiculos.pdf')
  })

  it('filtra capítulos ignorando acentos e maiúsculas', () => {
    expect(filterManualSections('')).toHaveLength(11)

    const notif = filterManualSections('notificacoes')
    expect(notif.some((s) => s.id === 'notificacoes-push')).toBe(true)

    const cal = filterManualSections('calibragem')
    expect(cal.some((s) => s.id === 'rotinas-periodicas')).toBe(true)

    const ios = filterManualSections('iphone')
    expect(ios.some((s) => s.id === 'primeiros-passos')).toBe(true)
    expect(ios.some((s) => s.id === 'notificacoes-push')).toBe(true)
  })
})

describe('userManualPdf', () => {
  it('gera um documento PDF válido em bytes', async () => {
    const bytes = await generateUserManualPdfBytes()
    expect(bytes.byteLength).toBeGreaterThan(5000)

    const header = new TextDecoder().decode(bytes.slice(0, 5))
    expect(header).toBe('%PDF-')
  })
})

