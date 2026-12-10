import type { Tables } from '~/types/database.types'
import type { FuelEntryRecord } from '~/utils/fuelCalculations'

export type TripStatus = 'planejada' | 'em_andamento' | 'concluida'
export type TripStopType =
  | 'saida'
  | 'abastecimento'
  | 'descanso'
  | 'ponto_turistico'
  | 'pedagio'
  | 'hospedagem'
  | 'parada'
  | 'chegada'
export type TripChecklistCategory =
  | 'moto_veiculo'
  | 'documentos'
  | 'bagagem'
  | 'seguranca'
  | 'geral'

export type TripRecord = Tables<'viagens'>
export type TripStopRecord = Tables<'paradas_viagem'>
export type TripChecklistRecord = Tables<'checklists'>

export interface DefaultChecklistPresetItem {
  categoria: TripChecklistCategory
  titulo: string
  ordem: number
}

export interface TripSummaryMetrics {
  totalAbastecimentos: number
  totalLitros: number
  totalGasto: number
  precoMedioLitro: number | null
  distanciaKm: number | null
  mediaKmPorL: number | null
  custoPorKm: number | null
  paradasConcluidas: number
  totalParadas: number
  checklistConcluidos: number
  totalChecklist: number
  checklistPercent: number
}

export const TRIP_STOP_TYPE_OPTIONS: ReadonlyArray<{ value: TripStopType; label: string }> = [
  { value: 'saida', label: 'Saída' },
  { value: 'abastecimento', label: 'Abastecimento' },
  { value: 'descanso', label: 'Descanso / Café' },
  { value: 'ponto_turistico', label: 'Mirante / Ponto turístico' },
  { value: 'pedagio', label: 'Pedágio / Balsa' },
  { value: 'hospedagem', label: 'Hospedagem' },
  { value: 'parada', label: 'Outra parada' },
  { value: 'chegada', label: 'Chegada' },
]

export const TRIP_CHECKLIST_CATEGORY_OPTIONS: ReadonlyArray<{
  value: TripChecklistCategory
  label: string
}> = [
  { value: 'moto_veiculo', label: 'Veículo' },
  { value: 'documentos', label: 'Documentos' },
  { value: 'seguranca', label: 'Segurança' },
  { value: 'bagagem', label: 'Bagagem' },
  { value: 'geral', label: 'Geral' },
]

export function getTripStatusLabel(status: string): string {
  switch (status) {
    case 'em_andamento':
      return 'Em andamento'
    case 'concluida':
      return 'Concluída'
    default:
      return 'Planejada'
  }
}

export function getStopTypeLabel(tipo: string): string {
  return TRIP_STOP_TYPE_OPTIONS.find((opt) => opt.value === tipo)?.label ?? 'Parada'
}

export function getChecklistCategoryLabel(categoria: string): string {
  return (
    TRIP_CHECKLIST_CATEGORY_OPTIONS.find((opt) => opt.value === categoria)?.label ?? 'Geral'
  )
}

export function getDefaultChecklistPreset(vehicleType: string): DefaultChecklistPresetItem[] {
  if (vehicleType === 'carro') {
    return [
      { categoria: 'moto_veiculo', titulo: 'Calibrar os 4 pneus + estepe', ordem: 1 },
      { categoria: 'moto_veiculo', titulo: 'Conferir óleo, água e palhetas', ordem: 2 },
      { categoria: 'documentos', titulo: 'CNH, CRLV digital e seguro em dia', ordem: 3 },
      { categoria: 'seguranca', titulo: 'Triângulo, macaco, chave de roda e lanterna', ordem: 4 },
      { categoria: 'bagagem', titulo: 'Carregador veicular, cabo e suporte de celular', ordem: 5 },
      { categoria: 'geral', titulo: 'Mapas offline e reserva de emergência', ordem: 6 },
    ]
  }

  return [
    { categoria: 'moto_veiculo', titulo: 'Calibrar pneus a frio (diant./tras.)', ordem: 1 },
    { categoria: 'moto_veiculo', titulo: 'Lubrificar/esticar corrente e conferir óleo', ordem: 2 },
    { categoria: 'documentos', titulo: 'CNH, CRLV digital e seguro/assistência', ordem: 3 },
    { categoria: 'seguranca', titulo: 'Kit reparo de pneu, mini compressor e capa de chuva', ordem: 4 },
    { categoria: 'seguranca', titulo: 'Jaqueta, luvas, bota e capacete revisados', ordem: 5 },
    { categoria: 'bagagem', titulo: 'Baús/alforges travados, powerbank e cabos', ordem: 6 },
  ]
}

export function calculateTripMetrics(
  trip: Pick<TripRecord, 'odo_inicio' | 'odo_fim' | 'km_estimado'>,
  linkedEntries: readonly FuelEntryRecord[],
  stops: readonly TripStopRecord[],
  checklistItems: readonly TripChecklistRecord[],
): TripSummaryMetrics {
  let totalLitros = 0
  let totalGasto = 0
  const odoValues: number[] = []

  if (trip.odo_inicio !== null && trip.odo_inicio !== undefined) {
    odoValues.push(Number(trip.odo_inicio))
  }
  if (trip.odo_fim !== null && trip.odo_fim !== undefined) {
    odoValues.push(Number(trip.odo_fim))
  }

  for (const entry of linkedEntries) {
    if (entry.litros !== null && entry.litros !== undefined) {
      totalLitros += Number(entry.litros)
    }
    totalGasto += Number(entry.valor_pago ?? 0)
    if (entry.odo_km !== null && entry.odo_km !== undefined) {
      odoValues.push(Number(entry.odo_km))
    }
  }

  for (const stop of stops) {
    if (stop.checkin_odo_km !== null && stop.checkin_odo_km !== undefined) {
      odoValues.push(Number(stop.checkin_odo_km))
    }
  }

  let distanciaKm: number | null = null
  if (
    trip.odo_inicio !== null &&
    trip.odo_inicio !== undefined &&
    trip.odo_fim !== null &&
    trip.odo_fim !== undefined &&
    trip.odo_fim >= trip.odo_inicio
  ) {
    distanciaKm = trip.odo_fim - trip.odo_inicio
  } else if (odoValues.length >= 2) {
    const minOdo = Math.min(...odoValues)
    const maxOdo = Math.max(...odoValues)
    if (maxOdo > minOdo) {
      distanciaKm = maxOdo - minOdo
    }
  }

  const precoMedioLitro = totalLitros > 0 ? totalGasto / totalLitros : null
  const mediaKmPorL =
    distanciaKm !== null && distanciaKm > 0 && totalLitros > 0 ? distanciaKm / totalLitros : null
  const custoPorKm =
    distanciaKm !== null && distanciaKm > 0 && totalGasto > 0 ? totalGasto / distanciaKm : null

  const totalParadas = stops.length
  const paradasConcluidas = stops.filter((s) => Boolean(s.checkin_em)).length
  const totalChecklist = checklistItems.length
  const checklistConcluidos = checklistItems.filter((c) => c.concluido).length
  const checklistPercent =
    totalChecklist > 0 ? Math.round((checklistConcluidos / totalChecklist) * 100) : 0

  return {
    totalAbastecimentos: linkedEntries.length,
    totalLitros,
    totalGasto,
    precoMedioLitro,
    distanciaKm,
    mediaKmPorL,
    custoPorKm,
    paradasConcluidas,
    totalParadas,
    checklistConcluidos,
    totalChecklist,
    checklistPercent,
  }
}

