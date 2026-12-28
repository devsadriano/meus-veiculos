import {
  formatTripIsoDateBr,
  getStopTypeLabel,
  getTripDateRangeSummary,
  groupStopsByDay,
  resolveTripDayDateIso,
  type TripPhotoRecord,
  type TripRecord,
  type TripStopRecord,
  type TripSummaryMetrics,
} from '~/utils/tripHelpers'

export type TripStoryStyle = 'diario' | 'roteiro' | 'social'

export const TRIP_STORY_STYLE_OPTIONS: ReadonlyArray<{
  value: TripStoryStyle
  label: string
  hint: string
}> = [
  {
    value: 'diario',
    label: 'Diário de Estrada',
    hint: 'Narrativa envolvente contando a jornada dia a dia.',
  },
  {
    value: 'roteiro',
    label: 'Roteiro & Dicas',
    hint: 'Resumo prático para compartilhar com outros viajantes.',
  },
  {
    value: 'social',
    label: 'WhatsApp / Instagram',
    hint: 'Texto curto, vibrante e pronto para postar.',
  },
]

export interface TripStoryPhotoItem {
  id: string
  url: string | null
  blob: Blob | null
  legenda: string | null
  capturadaEm: string
  isPending: boolean
}

export interface TripStoryStopEntry {
  stop: TripStopRecord
  photos: TripStoryPhotoItem[]
}

export interface TripStoryChapter {
  dayNumber: number
  dateIso: string | null
  dateLabel: string | null
  entries: TripStoryStopEntry[]
}

export interface TripStoryChaptersResult {
  chapters: TripStoryChapter[]
  loosePhotos: TripStoryPhotoItem[]
  totalPhotos: number
}

export interface TripStoryAiPayload {
  style: TripStoryStyle
  trip: {
    titulo: string
    veiculo: string
    origem: string | null
    destino: string | null
    periodo: string | null
    observacoes: string | null
  }
  metrics: {
    distanciaKm: number | null
    totalLitros: number
    totalGastoCombustivel: number
    totalGastosExtras: number
    totalGastoGeral: number
    mediaKmPorL: number | null
    paradasConcluidas: number
    totalParadas: number
  }
  chapters: Array<{
    dia: number
    data: string | null
    paradas: Array<{
      titulo: string
      tipo: string
      endereco: string | null
      kmPrevisto: number | null
      horarioPrevisto: string | null
      checkinEm: string | null
      checkinOdoKm: number | null
      observacoes: string | null
      relato: string | null
      fotos: Array<{
        legenda: string | null
        capturadaEm: string
      }>
    }>
  }>
  fotosExtras: Array<{
    legenda: string | null
    capturadaEm: string
  }>
}

function truncateText(raw: string | null | undefined, maxLen: number): string | null {
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed
}

function formatDateTimePtBr(iso: string | null | undefined): string | null {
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

export function buildTripStoryChapters(
  trip: Pick<TripRecord, 'data_prevista_inicio' | 'data_inicio'>,
  stops: readonly TripStopRecord[],
  remotePhotos: readonly TripPhotoRecord[],
  signedUrls: Readonly<Record<string, string>> = {},
  pendingPhotos: ReadonlyArray<{
    id: string
    paradaId: string | null
    url: string | null
    blob: Blob | null
    legenda: string | null
    capturadaEm: string
  }> = [],
): TripStoryChaptersResult {
  const photosByStopId = new Map<string, TripStoryPhotoItem[]>()
  const loosePhotos: TripStoryPhotoItem[] = []
  const validStopIds = new Set(stops.map((s) => s.id))

  const pushPhoto = (paradaId: string | null, item: TripStoryPhotoItem) => {
    if (paradaId && validStopIds.has(paradaId)) {
      const list = photosByStopId.get(paradaId)
      if (list) {
        list.push(item)
      } else {
        photosByStopId.set(paradaId, [item])
      }
    } else {
      loosePhotos.push(item)
    }
  }

  for (const photo of remotePhotos) {
    pushPhoto(photo.parada_id, {
      id: photo.id,
      url: signedUrls[photo.foto_url] ?? null,
      blob: null,
      legenda: photo.legenda,
      capturadaEm: photo.capturada_em,
      isPending: false,
    })
  }

  for (const pending of pendingPhotos) {
    pushPhoto(pending.paradaId, {
      id: `pending-${pending.id}`,
      url: pending.url,
      blob: pending.blob,
      legenda: pending.legenda,
      capturadaEm: pending.capturadaEm,
      isPending: true,
    })
  }

  const sortPhotos = (list: TripStoryPhotoItem[]) =>
    list.sort((a, b) => a.capturadaEm.localeCompare(b.capturadaEm))

  for (const list of photosByStopId.values()) {
    sortPhotos(list)
  }
  sortPhotos(loosePhotos)

  const grouped = groupStopsByDay(stops)
  const chapters: TripStoryChapter[] = grouped.map((group) => {
    const dateIso = resolveTripDayDateIso(trip, group.dayNumber, group.stops)
    return {
      dayNumber: group.dayNumber,
      dateIso,
      dateLabel: dateIso ? formatTripIsoDateBr(dateIso, { includeWeekday: true }) : null,
      entries: group.stops.map((stop) => ({
        stop,
        photos: photosByStopId.get(stop.id) ?? [],
      })),
    }
  })

  return {
    chapters,
    loosePhotos,
    totalPhotos: remotePhotos.length + pendingPhotos.length,
  }
}

export function buildTripStoryPlainText(
  trip: TripRecord,
  vehicleLabel: string,
  metrics: TripSummaryMetrics,
  chapters: readonly TripStoryChapter[],
  customNarrative?: string | null,
): string {
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
  const dateSummary = getTripDateRangeSummary(
    trip,
    chapters.flatMap((c) => c.entries.map((e) => e.stop)),
  )

  const lines: string[] = [
    `📖 História da Viagem — ${trip.titulo}`,
    `🏍️ Veículo: ${vehicleLabel}`,
  ]

  if (trip.origem || trip.destino) {
    lines.push(`📍 Rota: ${trip.origem || 'Origem'} → ${trip.destino || 'Destino'}`)
  }
  if (dateSummary.rangeLabel) {
    lines.push(`📅 Período: ${dateSummary.rangeLabel}`)
  }

  lines.push('')
  lines.push(
    `📊 Resumo: ${
      metrics.distanciaKm !== null
        ? `${metrics.distanciaKm.toLocaleString('pt-BR')} km`
        : trip.km_estimado
          ? `~${trip.km_estimado.toLocaleString('pt-BR')} km est.`
          : '—'
    } · Média: ${
      metrics.mediaKmPorL !== null ? `${metrics.mediaKmPorL.toFixed(2).replace('.', ',')} km/L` : '—'
    } · Total: ${currency.format(metrics.totalGastoGeral)} · Check-ins: ${metrics.paradasConcluidas}/${metrics.totalParadas}`,
  )

  const narrative = customNarrative?.trim() || trip.historia_gerada?.trim() || ''
  if (narrative) {
    lines.push('')
    lines.push(narrative)
  }

  if (chapters.length > 0) {
    lines.push('')
    lines.push('— Diário por Dia —')
    for (const chapter of chapters) {
      lines.push('')
      lines.push(
        `DIA ${chapter.dayNumber}${chapter.dateLabel ? ` · ${chapter.dateLabel}` : ''}`,
      )
      for (const { stop, photos } of chapter.entries) {
        const checkInfo = stop.checkin_em
          ? `✓ ${formatDateTimePtBr(stop.checkin_em) ?? ''}${stop.checkin_odo_km !== null ? ` · ${stop.checkin_odo_km.toLocaleString('pt-BR')} km` : ''}`
          : 'pendente'
        lines.push(`• ${stop.titulo} (${getStopTypeLabel(stop.tipo)}) — ${checkInfo}`)
        if (stop.local_busca?.trim()) {
          lines.push(`  Local: ${stop.local_busca.trim()}`)
        }
        if (stop.relato?.trim()) {
          lines.push(`  Relato: "${stop.relato.trim()}"`)
        }
        if (photos.length > 0) {
          lines.push(`  Fotos: ${photos.length} registro(s)`)
        }
      }
    }
  }

  lines.push('')
  lines.push('Gerado com Meus Veículos · Diário de Bordo')
  return lines.join('\n')
}

export function buildTripStoryAiPayload(
  trip: TripRecord,
  vehicleLabel: string,
  metrics: TripSummaryMetrics,
  storyResult: TripStoryChaptersResult,
  style: TripStoryStyle,
): TripStoryAiPayload {
  const dateSummary = getTripDateRangeSummary(
    trip,
    storyResult.chapters.flatMap((c) => c.entries.map((e) => e.stop)),
  )

  return {
    style,
    trip: {
      titulo: truncateText(trip.titulo, 160) ?? 'Viagem',
      veiculo: truncateText(vehicleLabel, 100) ?? 'Veículo',
      origem: truncateText(trip.origem, 120),
      destino: truncateText(trip.destino, 120),
      periodo: truncateText(dateSummary.rangeLabel, 100),
      observacoes: truncateText(trip.observacoes, 500),
    },
    metrics: {
      distanciaKm: metrics.distanciaKm ?? trip.km_estimado ?? null,
      totalLitros: Number(metrics.totalLitros.toFixed(2)),
      totalGastoCombustivel: Number(metrics.totalGasto.toFixed(2)),
      totalGastosExtras: Number(metrics.totalGastosExtras.toFixed(2)),
      totalGastoGeral: Number(metrics.totalGastoGeral.toFixed(2)),
      mediaKmPorL: metrics.mediaKmPorL !== null ? Number(metrics.mediaKmPorL.toFixed(2)) : null,
      paradasConcluidas: metrics.paradasConcluidas,
      totalParadas: metrics.totalParadas,
    },
    chapters: storyResult.chapters.slice(0, 15).map((chapter) => ({
      dia: chapter.dayNumber,
      data: chapter.dateLabel,
      paradas: chapter.entries.slice(0, 20).map(({ stop, photos }) => ({
        titulo: truncateText(stop.titulo, 120) ?? 'Parada',
        tipo: getStopTypeLabel(stop.tipo),
        endereco: truncateText(stop.local_busca, 180),
        kmPrevisto: stop.km_previsto,
        horarioPrevisto: truncateText(stop.horario_previsto, 40),
        checkinEm: formatDateTimePtBr(stop.checkin_em),
        checkinOdoKm: stop.checkin_odo_km,
        observacoes: truncateText(stop.observacoes, 260),
        relato: truncateText(stop.relato, 900),
        fotos: photos.slice(0, 10).map((ph) => ({
          legenda: truncateText(ph.legenda, 140),
          capturadaEm: formatDateTimePtBr(ph.capturadaEm) ?? ph.capturadaEm,
        })),
      })),
    })),
    fotosExtras: storyResult.loosePhotos.slice(0, 20).map((ph) => ({
      legenda: truncateText(ph.legenda, 140),
      capturadaEm: formatDateTimePtBr(ph.capturadaEm) ?? ph.capturadaEm,
    })),
  }
}

