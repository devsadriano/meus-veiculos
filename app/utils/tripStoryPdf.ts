import {
  getStopTypeLabel,
  getTripDateRangeSummary,
  type TripRecord,
  type TripSummaryMetrics,
} from './tripHelpers'
import type { TripStoryChaptersResult, TripStoryPhotoItem } from './tripStory'

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/→/g, '->')
    .replace(/–|—/g, '-')
    .replace(/“|”/g, '"')
    .replace(/‘|’/g, "'")
    .replace(/…/g, '...')
    .replace(/±/g, '+/-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/•/g, '-')
    .replace(/[^\x20-\xFF\n]/g, '')
}

function slugifyFilename(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'diario'
}

interface LoadedPdfImage {
  dataUrl: string
  format: 'JPEG' | 'PNG'
  aspectRatio: number
}

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (typeof FileReader === 'undefined') {
    return null
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function loadImageDimensions(dataUrl: string): Promise<number> {
  if (typeof Image === 'undefined') {
    return 4 / 3
  }
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img.naturalWidth / img.naturalHeight)
      } else {
        resolve(4 / 3)
      }
    }
    img.onerror = () => resolve(4 / 3)
    img.src = dataUrl
  })
}

async function loadPhotoForPdf(photo: TripStoryPhotoItem): Promise<LoadedPdfImage | null> {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    let blob = photo.blob
    if (!blob && photo.url) {
      const response = await fetch(photo.url)
      if (!response.ok) {
        return null
      }
      blob = await response.blob()
    }
    if (!blob) {
      return null
    }
    const dataUrl = await blobToDataUrl(blob)
    if (!dataUrl) {
      return null
    }
    const format: 'JPEG' | 'PNG' = blob.type.includes('png') ? 'PNG' : 'JPEG'
    const aspectRatio = await loadImageDimensions(dataUrl)
    return { dataUrl, format, aspectRatio }
  } catch {
    return null
  }
}

function formatDateTimePtBr(iso: string | null): string | null {
  if (!iso) {
    return null
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d)
}

export interface BuildTripStoryPdfParams {
  trip: TripRecord
  vehicleLabel: string
  metrics: TripSummaryMetrics
  story: TripStoryChaptersResult
  narrative?: string | null
  includeImages?: boolean
}

export async function buildTripStoryPdfDocument(params: BuildTripStoryPdfParams) {
  const { jsPDF } = await import('jspdf')
  const { trip, vehicleLabel, metrics, story } = params
  const includeImages = params.includeImages !== false

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 14
  const contentWidth = pageWidth - marginX * 2
  const bottomLimit = pageHeight - 16

  let y = 0

  const addNewPage = () => {
    doc.addPage()
    y = 16
  }

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      addNewPage()
    }
  }

  // Capa / Cabeçalho principal
  doc.setFillColor(15, 23, 42)
  doc.rect(0, 0, pageWidth, 48, 'F')
  doc.setFillColor(34, 211, 238)
  doc.rect(0, 48, pageWidth, 1.8, 'F')

  doc.setTextColor(34, 211, 238)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.text(sanitizePdfText(`DIARIO DE VIAGEM · ${vehicleLabel.toUpperCase()}`), marginX, 13)

  doc.setTextColor(248, 250, 252)
  doc.setFontSize(18)
  const titleLines = doc.splitTextToSize(sanitizePdfText(trip.titulo), contentWidth) as string[]
  doc.text(titleLines.slice(0, 2), marginX, 23)

  const routeLine =
    trip.origem || trip.destino
      ? `${trip.origem || 'Origem'} -> ${trip.destino || 'Destino'}`
      : ''
  const dateSummary = getTripDateRangeSummary(
    trip,
    story.chapters.flatMap((c) => c.entries.map((e) => e.stop)),
  )
  const metaParts = [routeLine, dateSummary.rangeLabel ?? ''].filter(Boolean)
  if (metaParts.length > 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(203, 213, 225)
    doc.text(sanitizePdfText(metaParts.join('  |  ')), marginX, 38)
  }

  y = 56

  // Cards de KPIs (4 colunas)
  const kpiGap = 3
  const kpiWidth = (contentWidth - kpiGap * 3) / 4
  const kpis = [
    {
      label: 'DISTANCIA',
      value:
        metrics.distanciaKm !== null
          ? `${metrics.distanciaKm.toLocaleString('pt-BR')} km`
          : trip.km_estimado
            ? `~${trip.km_estimado.toLocaleString('pt-BR')} km`
            : '-',
    },
    {
      label: 'MEDIA REAL',
      value:
        metrics.mediaKmPorL !== null
          ? `${metrics.mediaKmPorL.toFixed(2).replace('.', ',')} km/L`
          : '-',
    },
    {
      label: 'TOTAL VIAGEM',
      value: currency.format(metrics.totalGastoGeral),
    },
    {
      label: 'CHECK-INS / FOTOS',
      value: `${metrics.paradasConcluidas}/${metrics.totalParadas} · ${story.totalPhotos} foto(s)`,
    },
  ]

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap)
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(x, y, kpiWidth, 16, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.5)
    doc.setTextColor(100, 116, 139)
    doc.text(sanitizePdfText(kpi.label), x + 2.5, y + 5.2)
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text(sanitizePdfText(kpi.value), x + 2.5, y + 12)
  })

  y += 23

  // Narrativa / História gerada
  const narrativeText = params.narrative?.trim() || trip.historia_gerada?.trim() || ''
  if (narrativeText) {
    ensureSpace(24)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(8, 145, 178)
    doc.text('A História da Viagem', marginX, y)
    y += 5

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.6)
    doc.setTextColor(30, 41, 59)
    const paragraphs = narrativeText.split(/\n+/).filter((p) => p.trim().length > 0)
    for (const para of paragraphs) {
      const pLines = doc.splitTextToSize(sanitizePdfText(para.trim()), contentWidth) as string[]
      ensureSpace(pLines.length * 4.5 + 3)
      doc.text(pLines, marginX, y)
      y += pLines.length * 4.5 + 2.5
    }
    y += 4
  }

  const renderPhotoGrid = async (photos: readonly TripStoryPhotoItem[]) => {
    if (!includeImages || photos.length === 0) {
      return
    }
    const imgGap = 4
    const colWidth = (contentWidth - imgGap) / 2
    const maxImgHeight = 46

    for (let i = 0; i < photos.length; i += 2) {
      const rowPhotos = photos.slice(i, i + 2)
      const loadedRow = await Promise.all(rowPhotos.map((ph) => loadPhotoForPdf(ph)))
      const validPairs = rowPhotos
        .map((photo, idx) => ({ photo, loaded: loadedRow[idx] ?? null }))
        .filter((item): item is { photo: TripStoryPhotoItem; loaded: LoadedPdfImage } => Boolean(item.loaded))

      if (validPairs.length === 0) {
        continue
      }

      const rowHeight = Math.min(
        maxImgHeight,
        Math.max(
          ...validPairs.map((pair) =>
            Math.min(maxImgHeight, colWidth / Math.max(0.6, pair.loaded.aspectRatio)),
          ),
        ),
      )

      ensureSpace(rowHeight + 10)

      validPairs.forEach((pair, colIdx) => {
        const x = marginX + colIdx * (colWidth + imgGap)
        const targetH = Math.min(rowHeight, colWidth / Math.max(0.6, pair.loaded.aspectRatio))
        const targetW = Math.min(colWidth, targetH * Math.max(0.6, pair.loaded.aspectRatio))
        const drawX = x + (colWidth - targetW) / 2
        try {
          doc.setFillColor(241, 245, 249)
          doc.roundedRect(x, y, colWidth, rowHeight, 1.5, 1.5, 'F')
          doc.addImage(
            pair.loaded.dataUrl,
            pair.loaded.format,
            drawX,
            y + (rowHeight - targetH) / 2,
            targetW,
            targetH,
          )
        } catch {
          // Ignora imagem inválida sem interromper o PDF
        }
        const caption = pair.photo.legenda?.trim() || formatDateTimePtBr(pair.photo.capturadaEm) || ''
        if (caption) {
          doc.setFont('helvetica', 'normal')
          doc.setFontSize(7.2)
          doc.setTextColor(71, 85, 105)
          const capLine = sanitizePdfText(caption).slice(0, 56)
          doc.text(capLine, x + 1, y + rowHeight + 3.5)
        }
      })

      y += rowHeight + 7.5
    }
  }

  // Capítulos dia a dia
  for (const chapter of story.chapters) {
    ensureSpace(22)
    doc.setFillColor(15, 23, 42)
    doc.roundedRect(marginX, y, contentWidth, 8.5, 1.5, 1.5, 'F')
    doc.setTextColor(34, 211, 238)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    const dayHeader = `DIA ${chapter.dayNumber}${chapter.dateLabel ? ` · ${chapter.dateLabel}` : ''}`
    doc.text(sanitizePdfText(dayHeader), marginX + 3.5, y + 5.7)
    y += 12.5

    for (const { stop, photos } of chapter.entries) {
      ensureSpace(18)

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10.5)
      doc.setTextColor(15, 23, 42)
      doc.text(sanitizePdfText(stop.titulo), marginX, y)
      y += 4.5

      const metaLineParts = [getStopTypeLabel(stop.tipo)]
      if (stop.km_previsto !== null) {
        metaLineParts.push(`Km ${stop.km_previsto.toLocaleString('pt-BR')}`)
      }
      if (stop.checkin_em) {
        metaLineParts.push(`Check-in ${formatDateTimePtBr(stop.checkin_em) ?? ''}`)
      }
      if (stop.checkin_odo_km !== null) {
        metaLineParts.push(`ODO ${stop.checkin_odo_km.toLocaleString('pt-BR')} km`)
      }
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.2)
      doc.setTextColor(100, 116, 139)
      doc.text(sanitizePdfText(metaLineParts.join(' · ')), marginX, y)
      y += 4

      if (stop.local_busca?.trim()) {
        const addrLines = doc.splitTextToSize(
          sanitizePdfText(stop.local_busca.trim()),
          contentWidth,
        ) as string[]
        ensureSpace(addrLines.length * 3.8 + 2)
        doc.setFontSize(8)
        doc.setTextColor(71, 85, 105)
        doc.text(addrLines, marginX, y)
        y += addrLines.length * 3.8 + 1.5
      }

      if (stop.relato?.trim()) {
        const relatoLines = doc.splitTextToSize(
          sanitizePdfText(`"${stop.relato.trim()}"`),
          contentWidth - 7,
        ) as string[]
        const boxHeight = relatoLines.length * 4.2 + 5
        ensureSpace(boxHeight + 3)
        doc.setFillColor(236, 254, 255)
        doc.setDrawColor(8, 145, 178)
        doc.roundedRect(marginX, y, contentWidth, boxHeight, 1.5, 1.5, 'F')
        doc.rect(marginX, y, 1.4, boxHeight, 'F')
        doc.setFont('helvetica', 'italic')
        doc.setFontSize(8.8)
        doc.setTextColor(15, 23, 42)
        doc.text(relatoLines, marginX + 4, y + 4.5)
        y += boxHeight + 2.5
      } else if (stop.observacoes?.trim()) {
        const obsLines = doc.splitTextToSize(
          sanitizePdfText(stop.observacoes.trim()),
          contentWidth,
        ) as string[]
        ensureSpace(obsLines.length * 3.8 + 2)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8.2)
        doc.setTextColor(71, 85, 105)
        doc.text(obsLines, marginX, y)
        y += obsLines.length * 3.8 + 1.5
      }

      if (photos.length > 0) {
        y += 1
        await renderPhotoGrid(photos)
      }

      doc.setDrawColor(226, 232, 240)
      doc.line(marginX, y, pageWidth - marginX, y)
      y += 5
    }
  }

  // Fotos extras do álbum (não vinculadas a uma parada específica)
  if (story.loosePhotos.length > 0) {
    ensureSpace(20)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(15, 23, 42)
    doc.text('Outros Momentos da Viagem', marginX, y)
    y += 5
    await renderPhotoGrid(story.loosePhotos)
  }

  // Rodapé paginado
  const pageCount = doc.getNumberOfPages()
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(148, 163, 184)
    doc.text('Meus Veículos · Diário de Bordo', marginX, pageHeight - 8)
    doc.text(`Página ${p} de ${pageCount}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    })
  }

  return doc
}

export async function downloadTripStoryPdf(params: BuildTripStoryPdfParams): Promise<void> {
  const doc = await buildTripStoryPdfDocument(params)
  const slug = slugifyFilename(params.trip.titulo)
  doc.save(`historia-viagem-${slug}.pdf`)
}

