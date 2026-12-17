import {
  USER_MANUAL_FAQS,
  USER_MANUAL_META,
  USER_MANUAL_SECTIONS,
} from './userManualContent'

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/→/g, '->')
    .replace(/▲/g, '[*]')
    .replace(/±/g, '+/-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x20-\xFF\n]/g, '')
}

export async function buildUserManualPdfDocument() {
  const { jsPDF } = await import('jspdf')

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 16
  const contentWidth = pageWidth - marginX * 2
  const bottomLimit = pageHeight - 18

  let y = 0

  const addNewPage = () => {
    doc.addPage()
    y = 18
  }

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      addNewPage()
    }
  }

  // Capa / Banner superior na página 1
  doc.setFillColor(15, 23, 42) // slate-900
  doc.rect(0, 0, pageWidth, 44, 'F')
  doc.setFillColor(34, 211, 238) // cyan-400
  doc.rect(0, 44, pageWidth, 1.5, 'F')

  doc.setTextColor(34, 211, 238)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text('GUIA OFICIAL DO USUARIO', marginX, 14)

  doc.setTextColor(248, 250, 252)
  doc.setFontSize(20)
  doc.text(sanitizePdfText(USER_MANUAL_META.title), marginX, 24)

  doc.setTextColor(203, 213, 225)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  const subtitleLines = doc.splitTextToSize(
    sanitizePdfText(USER_MANUAL_META.subtitle),
    contentWidth,
  ) as string[]
  doc.text(subtitleLines, marginX, 32)

  const generatedLabel = `Gerado em ${new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
  }).format(new Date())}`
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(generatedLabel, pageWidth - marginX, 14, { align: 'right' })

  y = 54

  // Sumário
  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Sumário do Manual', marginX, y)
  y += 6

  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  const tocHeight = (USER_MANUAL_SECTIONS.length + 1) * 5.2 + 6
  doc.roundedRect(marginX, y, contentWidth, tocHeight, 2.5, 2.5, 'FD')
  y += 5.5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.2)
  doc.setTextColor(51, 65, 85)
  for (const section of USER_MANUAL_SECTIONS) {
    doc.text(
      sanitizePdfText(`${section.number}. ${section.title}`),
      marginX + 4,
      y,
    )
    y += 5.2
  }
  doc.text('12. Perguntas Frequentes (FAQ)', marginX + 4, y)
  y += 9

  // Capítulos
  for (const section of USER_MANUAL_SECTIONS) {
    ensureSpace(34)

    // Cabeçalho do capítulo
    doc.setFillColor(8, 145, 178) // cyan-600
    doc.roundedRect(marginX, y, 8, 7, 1.5, 1.5, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.text(String(section.number), marginX + 4, y + 4.9, { align: 'center' })

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    const titleLines = doc.splitTextToSize(
      sanitizePdfText(section.title),
      contentWidth - 11,
    ) as string[]
    doc.text(titleLines, marginX + 11, y + 5)
    y += Math.max(9, titleLines.length * 5.8 + 3)

    // Resumo
    doc.setTextColor(71, 85, 105)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    const summaryLines = doc.splitTextToSize(
      sanitizePdfText(section.summary),
      contentWidth,
    ) as string[]
    ensureSpace(summaryLines.length * 4.6 + 4)
    doc.text(summaryLines, marginX, y)
    y += summaryLines.length * 4.6 + 3.5

    // Passos do capítulo
    for (let idx = 0; idx < section.steps.length; idx++) {
      const step = section.steps[idx]!
      const stepTitleLines = doc.splitTextToSize(
        sanitizePdfText(`${section.number}.${idx + 1} ${step.title}`),
        contentWidth - 4,
      ) as string[]
      const stepDescLines = doc.splitTextToSize(
        sanitizePdfText(step.description),
        contentWidth - 4,
      ) as string[]

      const blockHeight = stepTitleLines.length * 4.6 + stepDescLines.length * 4.4 + 3.5
      ensureSpace(blockHeight)

      doc.setFillColor(203, 213, 225)
      doc.rect(marginX, y - 3, 1.2, blockHeight - 2, 'F')

      doc.setTextColor(15, 23, 42)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.8)
      doc.text(stepTitleLines, marginX + 4, y)
      y += stepTitleLines.length * 4.6

      doc.setTextColor(51, 65, 85)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9.2)
      doc.text(stepDescLines, marginX + 4, y)
      y += stepDescLines.length * 4.4 + 3.2
    }

    // Dicas / Alertas
    for (const tip of section.tips) {
      const prefix = tip.variant === 'warning' ? 'Atenção: ' : 'Dica: '
      const tipLines = doc.splitTextToSize(
        sanitizePdfText(`${prefix}${tip.text}`),
        contentWidth - 8,
      ) as string[]
      const boxHeight = tipLines.length * 4.4 + 6
      ensureSpace(boxHeight + 4)

      if (tip.variant === 'warning') {
        doc.setFillColor(255, 251, 235)
        doc.setDrawColor(245, 158, 11)
      } else {
        doc.setFillColor(240, 249, 255)
        doc.setDrawColor(6, 182, 212)
      }
      doc.roundedRect(marginX, y - 1, contentWidth, boxHeight, 2, 2, 'FD')

      doc.setTextColor(tip.variant === 'warning' ? 146 : 14, tip.variant === 'warning' ? 64 : 116, tip.variant === 'warning' ? 14 : 144)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(8.8)
      doc.text(tipLines, marginX + 4, y + 4)
      y += boxHeight + 4
    }

    y += 4
  }

  // Seção FAQ
  ensureSpace(28)
  doc.setFillColor(15, 23, 42)
  doc.roundedRect(marginX, y, contentWidth, 8.5, 2, 2, 'F')
  doc.setTextColor(248, 250, 252)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('12. Perguntas Frequentes (FAQ)', marginX + 4, y + 5.8)
  y += 13

  for (const faq of USER_MANUAL_FAQS) {
    const qLines = doc.splitTextToSize(
      sanitizePdfText(`P: ${faq.question}`),
      contentWidth,
    ) as string[]
    const aLines = doc.splitTextToSize(
      sanitizePdfText(`R: ${faq.answer}`),
      contentWidth,
    ) as string[]
    const needed = qLines.length * 4.6 + aLines.length * 4.4 + 4.5
    ensureSpace(needed)

    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.text(qLines, marginX, y)
    y += qLines.length * 4.6

    doc.setTextColor(51, 65, 85)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.1)
    doc.text(aLines, marginX, y)
    y += aLines.length * 4.4 + 4
  }

  // Rodapé em todas as páginas
  const totalPages = doc.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setDrawColor(226, 232, 240)
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text('Meus Veículos — Diário de Bordo Multi-Veículo', marginX, pageHeight - 8.5)
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    })
  }

  return doc
}

export async function generateUserManualPdfBytes(): Promise<Uint8Array> {
  const doc = await buildUserManualPdfDocument()
  return new Uint8Array(doc.output('arraybuffer'))
}

export async function downloadUserManualPdf(): Promise<void> {
  const doc = await buildUserManualPdfDocument()
  doc.save(USER_MANUAL_META.pdfFilename)
}

