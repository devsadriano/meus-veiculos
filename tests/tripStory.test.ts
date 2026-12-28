import { describe, expect, it } from 'vitest'
import type { TripPhotoRecord, TripRecord, TripStopRecord, TripSummaryMetrics } from '../app/utils/tripHelpers'
import {
  buildTripStoryAiPayload,
  buildTripStoryChapters,
  buildTripStoryPlainText,
} from '../app/utils/tripStory'
import { buildTripStoryPdfDocument } from '../app/utils/tripStoryPdf'

const baseTrip: TripRecord = {
  id: 't1',
  user_id: 'u1',
  veiculo_id: 'v1',
  titulo: 'Expedição Rota Biker 2027',
  origem: 'Campo Grande (MS)',
  destino: 'Curitiba (PR)',
  status: 'em_andamento',
  data_prevista_inicio: '2027-01-15',
  data_prevista_fim: '2027-01-18',
  data_inicio: '2027-01-15T09:00:00Z',
  data_fim: null,
  odo_inicio: 2100,
  odo_fim: null,
  km_estimado: 1570,
  observacoes: 'Revisão na Brava Motors.',
  historia_gerada: null,
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
}

const baseStops: TripStopRecord[] = [
  {
    id: 's1',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    ordem: 1,
    dia_numero: 1,
    data_prevista: '2027-01-15',
    horario_previsto: '06h00',
    titulo: 'Saída Campo Grande',
    tipo: 'saida',
    km_previsto: 0,
    local_busca: 'R. Santa Gertrúdes, 60 - Campo Grande - MS',
    checkin_em: '2027-01-15T10:00:00Z',
    checkin_odo_km: 2100,
    latitude: -20.41735,
    longitude: -54.638389,
    observacoes: 'Tanque cheio.',
    relato: 'Manhã fresca, moto revisada e tudo pronto para a estrada.',
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  },
  {
    id: 's2',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    ordem: 2,
    dia_numero: 3,
    data_prevista: '2027-01-17',
    horario_previsto: '10h32',
    titulo: 'Parada Rota 218',
    tipo: 'ponto_turistico',
    km_previsto: 1052,
    local_busca: 'Rod. PR-218, km 11 - Carlópolis - PR',
    checkin_em: '2027-01-17T13:40:00Z',
    checkin_odo_km: 3150,
    latitude: -23.41976,
    longitude: -49.70885,
    observacoes: 'Carimbo passaporte.',
    relato: 'Caldo de cana gelado e vista linda da represa.',
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  },
]

const basePhotos: TripPhotoRecord[] = [
  {
    id: 'p1',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    parada_id: 's2',
    foto_url: 'u1/t1/p1.jpg',
    legenda: 'Monumento 05',
    capturada_em: '2027-01-17T13:42:00Z',
    latitude: -23.41976,
    longitude: -49.70885,
    created_at: '2027-01-17T13:42:00Z',
  },
  {
    id: 'p2',
    user_id: 'u1',
    veiculo_id: 'v1',
    viagem_id: 't1',
    parada_id: null,
    foto_url: 'u1/t1/p2.jpg',
    legenda: 'Pôr do sol na serra',
    capturada_em: '2027-01-17T21:15:00Z',
    latitude: null,
    longitude: null,
    created_at: '2027-01-17T21:15:00Z',
  },
]

const baseMetrics: TripSummaryMetrics = {
  totalAbastecimentos: 4,
  totalLitros: 52.4,
  totalGasto: 320,
  totalGastosExtras: 180,
  totalGastoGeral: 500,
  gastosPorCategoria: {
    pedagio: 40,
    hospedagem: 100,
    alimentacao: 40,
    manutencao: 0,
    passeio: 0,
    outros: 0,
  },
  precoMedioLitro: 6.1,
  distanciaKm: 1050,
  mediaKmPorL: 20.04,
  custoPorKm: 0.3,
  custoGeralPorKm: 0.48,
  paradasConcluidas: 2,
  totalParadas: 2,
  checklistConcluidos: 6,
  totalChecklist: 6,
  checklistPercent: 100,
}

describe('tripStory', () => {
  it('agrupa capítulos por dia, associa fotos às paradas e separa fotos livres', () => {
    const result = buildTripStoryChapters(
      baseTrip,
      baseStops,
      basePhotos,
      { 'u1/t1/p1.jpg': 'https://example.com/p1.jpg' },
      [
        {
          id: 'pend1',
          paradaId: 's1',
          url: 'blob:123',
          blob: null,
          legenda: 'Saída offline',
          capturadaEm: '2027-01-15T10:01:00Z',
        },
      ],
    )

    expect(result.chapters).toHaveLength(2)
    expect(result.chapters[0]?.dayNumber).toBe(1)
    expect(result.chapters[0]?.entries[0]?.photos).toHaveLength(1)
    expect(result.chapters[0]?.entries[0]?.photos[0]?.isPending).toBe(true)
    expect(result.chapters[1]?.dayNumber).toBe(3)
    expect(result.chapters[1]?.entries[0]?.photos).toHaveLength(1)
    expect(result.chapters[1]?.entries[0]?.photos[0]?.url).toBe('https://example.com/p1.jpg')
    expect(result.loosePhotos).toHaveLength(1)
    expect(result.totalPhotos).toBe(3)
  })

  it('monta texto compartilhável e payload estruturado para a IA com relatos reais', () => {
    const story = buildTripStoryChapters(baseTrip, baseStops, basePhotos)
    const text = buildTripStoryPlainText(
      baseTrip,
      'IBEX 700',
      baseMetrics,
      story.chapters,
      'Uma viagem inesquecível pelo Paraná.',
    )

    expect(text).toContain('Expedição Rota Biker 2027')
    expect(text).toContain('Uma viagem inesquecível pelo Paraná.')
    expect(text).toContain('Caldo de cana gelado e vista linda da represa.')
    expect(text).toContain('20,04 km/L')

    const payload = buildTripStoryAiPayload(baseTrip, 'IBEX 700', baseMetrics, story, 'diario')
    expect(payload.style).toBe('diario')
    expect(payload.chapters).toHaveLength(2)
    expect(payload.chapters[1]?.paradas[0]?.relato).toContain('Caldo de cana gelado')
    expect(payload.fotosExtras).toHaveLength(1)
  })

  it('gera um PDF válido em bytes com capa, narrativa e capítulos', async () => {
    const story = buildTripStoryChapters(baseTrip, baseStops, basePhotos)
    const doc = await buildTripStoryPdfDocument({
      trip: baseTrip,
      vehicleLabel: 'IBEX 700',
      metrics: baseMetrics,
      story,
      narrative: 'Primeiro dia tranquilo saindo de Campo Grande rumo ao Paraná.',
      includeImages: false,
    })

    const bytes = new Uint8Array(doc.output('arraybuffer'))
    expect(bytes.byteLength).toBeGreaterThan(1500)
    const header = new TextDecoder().decode(bytes.slice(0, 5))
    expect(header).toBe('%PDF-')
  })
})

