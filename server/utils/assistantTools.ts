import { Type, type FunctionDeclaration } from '@google/genai'
import type { Tables } from '~/types/database.types'
import { computeVehicleAnalytics, type AnalyticsPeriod } from '~/utils/fuelAnalytics'
import {
  calculateFuelHistory,
  getFuelTypeLabel,
  type CalculatedFuelItem,
  type FuelEntryRecord,
} from '~/utils/fuelCalculations'
import {
  calculateTripMetrics,
  getTripStatusLabel,
  type TripExpenseRecord,
  type TripRecord,
  type TripStopRecord,
} from '~/utils/tripHelpers'
import {
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
  getMaintenanceTypeLabel,
  summarizeMaintenance,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
} from '~/utils/maintenanceCalculations'
import {
  buildUnifiedGarageAlerts,
  computeRetiredComponentStats,
  evaluateVehicleComponent,
  evaluateVehicleDocument,
  getComponentPositionLabel,
  getComponentTypeLabel,
  getDocumentTypeLabel,
  type VehicleComponentRecord,
  type VehicleDocumentRecord,
} from '~/utils/vehicleLifecycle'

export type AssistantVehicleRow = Tables<'veiculos'>

export interface AssistantDataContext {
  vehicles: AssistantVehicleRow[]
  entries: FuelEntryRecord[]
  trips?: TripRecord[]
  tripStops?: TripStopRecord[]
  tripExpenses?: TripExpenseRecord[]
  maintenancePlans?: MaintenancePlanRecord[]
  maintenances?: MaintenanceRecord[]
  vehicleComponents?: VehicleComponentRecord[]
  vehicleDocuments?: VehicleDocumentRecord[]
  activeVehicleId: string | null
  timeZone?: string
}

function formatIsoDateInTimeZone(iso: string, timeZone: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  }
}

function roundTo(value: number | null | undefined, decimals: number): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null
  }
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function resolveTargetVehicle(
  ctx: AssistantDataContext,
  veiculoApelido?: string | null,
): { vehicle: AssistantVehicleRow | null; error?: string } {
  if (ctx.vehicles.length === 0) {
    return { vehicle: null, error: 'Nenhum veículo cadastrado na Garagem.' }
  }

  const query = typeof veiculoApelido === 'string' ? veiculoApelido.trim().toLowerCase() : ''
  if (query) {
    const exact = ctx.vehicles.find((v) => v.apelido.trim().toLowerCase() === query)
    if (exact) {
      return { vehicle: exact }
    }
    const partial = ctx.vehicles.find((v) => {
      const full = `${v.apelido} ${v.marca} ${v.modelo}`.toLowerCase()
      return v.apelido.toLowerCase().includes(query) || full.includes(query)
    })
    if (partial) {
      return { vehicle: partial }
    }
    return {
      vehicle: null,
      error: `Veículo "${veiculoApelido}" não encontrado. Veículos disponíveis: ${ctx.vehicles.map((v) => v.apelido).join(', ')}.`,
    }
  }

  if (ctx.activeVehicleId) {
    const active = ctx.vehicles.find((v) => v.id === ctx.activeVehicleId)
    if (active) {
      return { vehicle: active }
    }
  }

  return {
    vehicle: ctx.vehicles.find((v) => v.is_default) ?? ctx.vehicles[0] ?? null,
  }
}

function serializeCalculatedItem(item: CalculatedFuelItem) {
  const litros = item.entry.litros !== null ? Number(item.entry.litros) : null
  const preco = item.entry.preco_litro !== null ? Number(item.entry.preco_litro) : null
  const valor = Number(item.entry.valor_pago) || 0

  return {
    data_hora: item.entry.data_hora,
    posto: item.entry.posto_nome || 'Não informado',
    combustivel: getFuelTypeLabel(item.entry.tipo_combustivel) || 'Não informado',
    odo_km: item.entry.odo_km,
    litros: roundTo(litros, 3),
    preco_litro: roundTo(preco, 3),
    valor_pago: roundTo(valor, 2),
    tanque_cheio: item.entry.tanque_cheio,
    falta_painel: item.entry.falta_painel || item.entry.odo_km === null,
    distancia_km: item.distanciaKm,
    km_por_litro: roundTo(item.kmPorLitro, 2),
    custo_por_km: roundTo(item.custoPorKm, 2),
    consolidou_parciais: item.consolidouRegistros,
  }
}

function summarizeCalculatedSlice(items: CalculatedFuelItem[]) {
  let totalGasto = 0
  let totalLitros = 0
  let distanciaMedidaKm = 0
  let litrosConsolidadosValidos = 0
  let valorConsolidadoValido = 0
  let trechosComConsumo = 0
  let pendentesFaltaPainel = 0
  let parciaisNoRecorte = 0

  let melhorConsumo: { km_por_litro: number; data_hora: string; posto: string } | null = null
  let piorConsumo: { km_por_litro: number; data_hora: string; posto: string } | null = null

  for (const item of items) {
    const valor = Number(item.entry.valor_pago) || 0
    const litros = item.entry.litros !== null ? Number(item.entry.litros) : 0
    totalGasto += valor
    if (litros > 0) {
      totalLitros += litros
    }
    if (item.entry.falta_painel || item.entry.odo_km === null) {
      pendentesFaltaPainel += 1
    }
    if (!item.entry.tanque_cheio) {
      parciaisNoRecorte += 1
    }

    if (
      item.kmPorLitro !== null &&
      item.distanciaKm !== null &&
      item.litrosConsolidados !== null &&
      item.litrosConsolidados > 0
    ) {
      trechosComConsumo += 1
      distanciaMedidaKm += item.distanciaKm
      litrosConsolidadosValidos += item.litrosConsolidados
      valorConsolidadoValido += item.valorConsolidado ?? valor

      const entrySnapshot = {
        km_por_litro: roundTo(item.kmPorLitro, 2) ?? 0,
        data_hora: item.entry.data_hora,
        posto: item.entry.posto_nome || 'Não informado',
      }
      if (!melhorConsumo || item.kmPorLitro > melhorConsumo.km_por_litro) {
        melhorConsumo = entrySnapshot
      }
      if (!piorConsumo || item.kmPorLitro < piorConsumo.km_por_litro) {
        piorConsumo = entrySnapshot
      }
    }
  }

  const mediaRealKmPorL =
    distanciaMedidaKm > 0 && litrosConsolidadosValidos > 0
      ? distanciaMedidaKm / litrosConsolidadosValidos
      : null
  const custoMedioPorKm =
    distanciaMedidaKm > 0 && valorConsolidadoValido > 0
      ? valorConsolidadoValido / distanciaMedidaKm
      : null
  const precoMedioLitro = totalLitros > 0 ? totalGasto / totalLitros : null

  return {
    quantidade_abastecimentos: items.length,
    trechos_com_consumo_calculado: trechosComConsumo,
    distancia_medida_km: distanciaMedidaKm,
    total_litros: roundTo(totalLitros, 3),
    total_gasto: roundTo(totalGasto, 2),
    preco_medio_litro: roundTo(precoMedioLitro, 3),
    media_real_km_por_l: roundTo(mediaRealKmPorL, 2),
    custo_medio_por_km: roundTo(custoMedioPorKm, 2),
    pendentes_falta_painel: pendentesFaltaPainel,
    abastecimentos_parciais: parciaisNoRecorte,
    melhor_consumo: melhorConsumo,
    pior_consumo: piorConsumo,
  }
}

export function toolListarVeiculosGaragem(ctx: AssistantDataContext): Record<string, unknown> {
  return {
    total_veiculos: ctx.vehicles.length,
    veiculo_ativo_id: ctx.activeVehicleId,
    veiculos: ctx.vehicles.map((v) => {
      const { summary } = calculateFuelHistory(ctx.entries, v.id)
      return {
        id: v.id,
        apelido: v.apelido,
        tipo: v.tipo,
        marca: v.marca,
        modelo: v.modelo,
        ano: v.ano,
        placa: v.placa,
        capacidade_tanque_litros: Number(v.capacidade_tanque_litros),
        reserva_litros: v.reserva_litros !== null ? Number(v.reserva_litros) : null,
        modo_uso_severo: v.modo_uso_severo,
        is_default: v.is_default,
        is_ativo: v.id === ctx.activeVehicleId,
        ultimo_odo_km: summary.ultimoOdoKm,
        media_geral_km_por_l: roundTo(summary.mediaGeralKmPorL, 2),
        total_abastecimentos: summary.totalRegistros,
      }
    }),
  }
}

export function toolAnalisarUltimosAbastecimentos(
  ctx: AssistantDataContext,
  args: { veiculo_apelido?: string | null; quantidade?: number | null },
): Record<string, unknown> {
  const { vehicle, error } = resolveTargetVehicle(ctx, args.veiculo_apelido)
  if (!vehicle) {
    return { erro: error ?? 'Veículo não encontrado.' }
  }

  const rawQty = typeof args.quantidade === 'number' && Number.isFinite(args.quantidade)
    ? Math.trunc(args.quantidade)
    : 3
  const quantidade = Math.min(50, Math.max(1, rawQty))

  const { items, summary } = calculateFuelHistory(ctx.entries, vehicle.id)
  const refuels = items.filter((item) => !item.isMarcoInicial)

  if (refuels.length === 0) {
    return {
      veiculo: vehicle.apelido,
      total_abastecimentos_veiculo: 0,
      mensagem: `Ainda não há abastecimentos registrados para ${vehicle.apelido}.`,
    }
  }

  const slice = refuels.slice(-quantidade)
  const recorte = summarizeCalculatedSlice(slice)

  const mediaGeral = roundTo(summary.mediaGeralKmPorL, 2)
  const diffVsGeral =
    recorte.media_real_km_por_l !== null && mediaGeral !== null
      ? roundTo(recorte.media_real_km_por_l - mediaGeral, 2)
      : null

  return {
    veiculo: {
      apelido: vehicle.apelido,
      marca: vehicle.marca,
      modelo: vehicle.modelo,
      capacidade_tanque_litros: Number(vehicle.capacidade_tanque_litros),
    },
    quantidade_solicitada: quantidade,
    quantidade_encontrada: slice.length,
    total_abastecimentos_veiculo: refuels.length,
    resumo_recorte: recorte,
    comparacao_com_historico_geral: {
      media_geral_km_por_l: mediaGeral,
      diferenca_km_por_l: diffVsGeral,
      custo_medio_geral_por_km: roundTo(summary.custoMedioPorKm, 2),
      ultimo_odo_km: summary.ultimoOdoKm,
    },
    abastecimentos: slice.map(serializeCalculatedItem),
  }
}

const VALID_PERIODS: ReadonlySet<AnalyticsPeriod> = new Set([
  'all',
  '30d',
  '90d',
  '6m',
  '12m',
  'ytd',
])

function normalizeFuelFilter(raw?: string | null): string | null {
  if (!raw || !raw.trim()) {
    return null
  }
  const normalized = raw.trim().toLowerCase()
  if (normalized.includes('aditiv')) return 'gasolina_aditivada'
  if (normalized.includes('premium') || normalized.includes('podium')) return 'gasolina_premium'
  if (normalized.includes('etanol') || normalized.includes('alcool') || normalized.includes('álcool')) {
    return 'etanol'
  }
  if (normalized.includes('comum') || normalized === 'gasolina') return 'gasolina_comum'
  return normalized
}

export function toolAnalisarPeriodoOuResumo(
  ctx: AssistantDataContext,
  args: {
    veiculo_apelido?: string | null
    periodo?: string | null
    data_inicio?: string | null
    data_fim?: string | null
    tipo_combustivel?: string | null
  },
): Record<string, unknown> {
  const { vehicle, error } = resolveTargetVehicle(ctx, args.veiculo_apelido)
  if (!vehicle) {
    return { erro: error ?? 'Veículo não encontrado.' }
  }

  const { items } = calculateFuelHistory(ctx.entries, vehicle.id)
  const fuelFilter = normalizeFuelFilter(args.tipo_combustivel)

  const hasCustomDates = Boolean(args.data_inicio || args.data_fim)
  if (hasCustomDates) {
    const tz = ctx.timeZone || 'America/Sao_Paulo'
    const startYmd = args.data_inicio?.trim() || null
    const endYmd = args.data_fim?.trim() || null

    const filtered = items.filter((item) => {
      if (item.isMarcoInicial) {
        return false
      }
      if (fuelFilter && item.entry.tipo_combustivel !== fuelFilter) {
        return false
      }
      const localYmd = formatIsoDateInTimeZone(item.entry.data_hora, tz)
      if (!localYmd) {
        return false
      }
      if (startYmd && localYmd < startYmd) {
        return false
      }
      if (endYmd && localYmd > endYmd) {
        return false
      }
      return true
    })

    return {
      veiculo: vehicle.apelido,
      filtro: {
        data_inicio: args.data_inicio ?? null,
        data_fim: args.data_fim ?? null,
        tipo_combustivel: fuelFilter,
      },
      resumo: summarizeCalculatedSlice(filtered),
      abastecimentos: filtered.slice(-15).map(serializeCalculatedItem),
    }
  }

  const periodo: AnalyticsPeriod =
    args.periodo && VALID_PERIODS.has(args.periodo as AnalyticsPeriod)
      ? (args.periodo as AnalyticsPeriod)
      : 'all'

  const analytics = computeVehicleAnalytics(
    items,
    {
      id: vehicle.id,
      apelido: vehicle.apelido,
      capacidade_tanque_litros: Number(vehicle.capacidade_tanque_litros),
      reserva_litros: vehicle.reserva_litros !== null ? Number(vehicle.reserva_litros) : null,
    },
    { period: periodo, fuelType: fuelFilter },
  )

  return {
    veiculo: vehicle.apelido,
    periodo: analytics.period,
    tipo_combustivel: fuelFilter,
    total_abastecimentos: analytics.totalAbastecimentos,
    distancia_medida_km: analytics.distanciaMedidaKm,
    total_litros: roundTo(analytics.totalLitros, 3),
    total_gasto: roundTo(analytics.totalGasto, 2),
    media_km_por_l: roundTo(analytics.mediaKmPorL, 2),
    media_l_por_100km: roundTo(analytics.mediaLPor100Km, 2),
    tendencia_recente_km_por_l: roundTo(analytics.tendenciaKmPorL, 2),
    custo_medio_por_km: roundTo(analytics.custoMedioPorKm, 2),
    ultimo_custo_por_km: roundTo(analytics.ultimoCustoPorKm, 2),
    preco_medio_litro: roundTo(analytics.avgPricePerLiter, 3),
    variacao_preco_pct: roundTo(analytics.priceVariationPct, 1),
    autonomia_total_km: roundTo(analytics.autonomiaTotalKm, 0),
    autonomia_ate_reserva_km: roundTo(analytics.autonomiaAteReservaKm, 0),
    gasto_medio_mensal: roundTo(analytics.gastoMedioMensal, 2),
    gasto_medio_por_abastecimento: roundTo(analytics.gastoMedioPorAbastecimento, 2),
    km_por_dia: roundTo(analytics.kmPorDia, 1),
    intervalo_medio_dias: roundTo(analytics.intervaloMedioDias, 1),
    recordes: analytics.records,
    resumo_mensal: analytics.monthlySeries.slice(-6).map((m) => ({
      mes: m.fullLabel,
      abastecimentos: m.count,
      total_gasto: roundTo(m.totalGasto, 2),
      total_litros: roundTo(m.totalLitros, 2),
      distancia_km: m.totalDistanciaKm,
    })),
  }
}

export function toolCompararPostosECombustiveis(
  ctx: AssistantDataContext,
  args: { veiculo_apelido?: string | null; periodo?: string | null },
): Record<string, unknown> {
  const { vehicle, error } = resolveTargetVehicle(ctx, args.veiculo_apelido)
  if (!vehicle) {
    return { erro: error ?? 'Veículo não encontrado.' }
  }

  const periodo: AnalyticsPeriod =
    args.periodo && VALID_PERIODS.has(args.periodo as AnalyticsPeriod)
      ? (args.periodo as AnalyticsPeriod)
      : 'all'

  const { items } = calculateFuelHistory(ctx.entries, vehicle.id)
  const analytics = computeVehicleAnalytics(
    items,
    {
      id: vehicle.id,
      apelido: vehicle.apelido,
      capacidade_tanque_litros: Number(vehicle.capacidade_tanque_litros),
      reserva_litros: vehicle.reserva_litros !== null ? Number(vehicle.reserva_litros) : null,
    },
    { period: periodo },
  )

  return {
    veiculo: vehicle.apelido,
    periodo: analytics.period,
    ranking_postos: analytics.stationRanking.map((s) => ({
      posto: s.name,
      visitas: s.visits,
      preco_medio_litro: roundTo(s.avgPricePerLiter, 3),
      media_km_por_l: roundTo(s.avgKmPorL, 2),
      total_gasto: roundTo(s.totalGasto, 2),
      total_litros: roundTo(s.totalLitros, 2),
    })),
    comparativo_combustiveis: analytics.fuelBreakdown.map((f) => ({
      combustivel: f.label,
      abastecimentos: f.count,
      total_litros: roundTo(f.totalLitros, 2),
      total_gasto: roundTo(f.totalGasto, 2),
      media_km_por_l: roundTo(f.mediaKmPorL, 2),
      custo_por_km: roundTo(f.custoPorKm, 2),
      participacao_litros_pct: roundTo(f.shareLitrosPct, 1),
      mais_economico: f.isMostEconomical,
    })),
  }
}

export function toolCompararVeiculos(ctx: AssistantDataContext): Record<string, unknown> {
  if (ctx.vehicles.length === 0) {
    return { total_veiculos: 0, mensagem: 'Nenhum veículo cadastrado na Garagem.' }
  }

  return {
    total_veiculos: ctx.vehicles.length,
    veiculos: ctx.vehicles.map((v) => {
      const { items, summary } = calculateFuelHistory(ctx.entries, v.id)
      const analytics = computeVehicleAnalytics(items, {
        id: v.id,
        apelido: v.apelido,
        capacidade_tanque_litros: Number(v.capacidade_tanque_litros),
        reserva_litros: v.reserva_litros !== null ? Number(v.reserva_litros) : null,
      })

      return {
        apelido: v.apelido,
        tipo: v.tipo,
        modelo: `${v.marca} ${v.modelo}`,
        ultimo_odo_km: summary.ultimoOdoKm,
        distancia_total_km: summary.distanciaTotalKm,
        total_abastecimentos: analytics.totalAbastecimentos,
        total_litros: roundTo(summary.totalLitros, 2),
        total_gasto: roundTo(summary.totalGasto, 2),
        media_km_por_l: roundTo(summary.mediaGeralKmPorL, 2),
        ultimo_consumo_km_por_l: roundTo(summary.ultimoConsumoKmPorL, 2),
        custo_medio_por_km: roundTo(summary.custoMedioPorKm, 2),
        autonomia_total_km: roundTo(analytics.autonomiaTotalKm, 0),
      }
    }),
  }
}

export const ASSISTANT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'listar_veiculos_garagem',
    description:
      'Lista todos os veículos cadastrados na Garagem do usuário com último odômetro, média geral e qual está ativo.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'analisar_ultimos_abastecimentos',
    description:
      'Calcula de forma exata a média ponderada real (km/L), custo/km, litros, gasto total e detalhes dos últimos N abastecimentos de um veículo, já tratando tanques parciais e falta de painel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        veiculo_apelido: {
          type: Type.STRING,
          description: 'Apelido ou modelo do veículo. Omita para usar o veículo ativo no app.',
        },
        quantidade: {
          type: Type.INTEGER,
          description: 'Quantidade de últimos abastecimentos a analisar (ex.: 3, 5, 10). Padrão: 3.',
        },
      },
    },
  },
  {
    name: 'analisar_periodo_ou_resumo',
    description:
      'Gera métricas completas, recordes, autonomia e evolução mensal de um veículo por período (all, 30d, 90d, 6m, 12m, ytd) ou por intervalo de datas específico (YYYY-MM-DD).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        veiculo_apelido: {
          type: Type.STRING,
          description: 'Apelido ou modelo do veículo. Omita para usar o veículo ativo.',
        },
        periodo: {
          type: Type.STRING,
          description: 'Um dos valores: all, 30d, 90d, 6m, 12m, ytd.',
        },
        data_inicio: {
          type: Type.STRING,
          description: 'Data inicial opcional no formato YYYY-MM-DD.',
        },
        data_fim: {
          type: Type.STRING,
          description: 'Data final opcional no formato YYYY-MM-DD.',
        },
        tipo_combustivel: {
          type: Type.STRING,
          description: 'Filtro opcional de combustível (ex.: gasolina_comum, gasolina_aditivada, gasolina_premium, etanol).',
        },
      },
    },
  },
  {
    name: 'comparar_postos_e_combustiveis',
    description:
      'Compara postos abastecidos (preço médio/L, consumo médio e gasto) e tipos de combustível (Gasolina Comum, Aditivada, Premium, Etanol) de um veículo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        veiculo_apelido: {
          type: Type.STRING,
          description: 'Apelido ou modelo do veículo. Omita para usar o veículo ativo.',
        },
        periodo: {
          type: Type.STRING,
          description: 'Período opcional: all, 30d, 90d, 6m, 12m, ytd.',
        },
      },
    },
  },
  {
    name: 'comparar_veiculos',
    description:
      'Compara consumo médio, custo por km, autonomia, distância e gasto total entre todos os veículos cadastrados na Garagem.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'obter_resumo_viagens',
    description:
      'Retorna as viagens planejadas, em andamento ou concluídas de um veículo, com distância, consumo km/L, gastos de combustível e extras (pedágios, hotel, alimentação), paradas concluídas e autonomia segura do tanque.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        veiculo_apelido: {
          type: Type.STRING,
          description: 'Apelido ou modelo do veículo. Omita para usar o veículo ativo.',
        },
        titulo_viagem: {
          type: Type.STRING,
          description: 'Filtro opcional pelo título da viagem (ex.: Curitiba).',
        },
      },
    },
  },
  {
    name: 'obter_status_manutencao',
    description:
      'Retorna odômetro atual unificado (abastecimentos + manutenções), status dos marcos de garantia e itens de desgaste (considerando modo de uso severo), próximos alertas, total investido e histórico recente de revisões/manutenções.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        veiculo_apelido: {
          type: Type.STRING,
          description: 'Apelido ou modelo do veículo. Omita para usar o veículo ativo.',
        },
      },
    },
  },
]

function toolObterResumoViagens(
  ctx: AssistantDataContext,
  args: { veiculo_apelido?: string | null; titulo_viagem?: string | null },
): Record<string, unknown> {
  const { vehicle, error } = resolveTargetVehicle(ctx, args.veiculo_apelido)
  if (!vehicle) {
    return { erro: error }
  }

  const allTrips = (ctx.trips ?? []).filter((t) => t.veiculo_id === vehicle.id)
  const q = typeof args.titulo_viagem === 'string' ? args.titulo_viagem.trim().toLowerCase() : ''
  const filteredTrips = q
    ? allTrips.filter((t) => t.titulo.toLowerCase().includes(q))
    : allTrips

  const history = calculateFuelHistory(ctx.entries, vehicle.id)
  const avg = history.summary.mediaGeralKmPorL
  const usableLiters = Math.max(
    1,
    Number(vehicle.capacidade_tanque_litros) - Number(vehicle.reserva_litros ?? 0),
  )
  const safeAutonomyKm = avg && avg > 0 ? roundTo(usableLiters * avg, 0) : null

  return {
    veiculo: vehicle.apelido,
    autonomia_segura_estimada_km: safeAutonomyKm,
    total_viagens: filteredTrips.length,
    viagens: filteredTrips.slice(0, 10).map((trip) => {
      const linkedEntries = ctx.entries.filter((e) => e.viagem_id === trip.id)
      const stops = (ctx.tripStops ?? []).filter((s) => s.viagem_id === trip.id)
      const expenses = (ctx.tripExpenses ?? []).filter((g) => g.viagem_id === trip.id)
      const metrics = calculateTripMetrics(trip, linkedEntries, stops, [], expenses)

      return {
        titulo: trip.titulo,
        status: getTripStatusLabel(trip.status),
        origem: trip.origem,
        destino: trip.destino,
        distancia_km: metrics.distanciaKm ?? trip.km_estimado,
        abastecimentos: metrics.totalAbastecimentos,
        litros: roundTo(metrics.totalLitros, 2),
        media_km_por_l: roundTo(metrics.mediaKmPorL, 2),
        gasto_combustivel: roundTo(metrics.totalGasto, 2),
        gastos_extras: roundTo(metrics.totalGastosExtras, 2),
        gasto_total_geral: roundTo(metrics.totalGastoGeral, 2),
        paradas_concluidas: metrics.paradasConcluidas,
        total_paradas: metrics.totalParadas,
      }
    }),
  }
}

export function toolObterStatusManutencao(
  ctx: AssistantDataContext,
  args: { veiculo_apelido?: string | null },
): Record<string, unknown> {
  const { vehicle, error } = resolveTargetVehicle(ctx, args.veiculo_apelido)
  if (!vehicle) {
    return { erro: error }
  }

  const vehiclePlans = (ctx.maintenancePlans ?? []).filter((p) => p.veiculo_id === vehicle.id)
  const vehicleMaint = (ctx.maintenances ?? [])
    .filter((m) => m.veiculo_id === vehicle.id)
    .slice()
    .sort((a, b) => b.data_realizacao.localeCompare(a.data_realizacao) || b.odo_km - a.odo_km)
  const vehicleComps = (ctx.vehicleComponents ?? []).filter((c) => c.veiculo_id === vehicle.id)
  const vehicleDocs = (ctx.vehicleDocuments ?? []).filter((d) => d.veiculo_id === vehicle.id)

  const vehicleEntries = ctx.entries.filter((e) => e.veiculo_id === vehicle.id)
  const fuelOdos = vehicleEntries.map((e) => e.odo_km)
  const maintOdos = vehicleMaint.map((m) => m.odo_km)
  const compOdos = vehicleComps.flatMap((c) => [c.odo_instalacao, c.odo_remocao])
  const odoAtual = computeCurrentVehicleOdometer(fuelOdos, [...maintOdos, ...compOdos])

  const latestVoltEntry = vehicleEntries
    .filter((e) => e.bateria_volts !== null && e.bateria_volts !== undefined)
    .slice()
    .sort((a, b) => b.data_hora.localeCompare(a.data_hora))[0]
  const latestBatteryVolts =
    latestVoltEntry?.bateria_volts !== null && latestVoltEntry?.bateria_volts !== undefined
      ? Number(latestVoltEntry.bateria_volts)
      : null

  const evaluated = evaluateAllMaintenancePlans(vehiclePlans, vehicle, vehicleMaint, odoAtual)
  const summary = summarizeMaintenance(evaluated, vehicleMaint, odoAtual)

  const activeComps = vehicleComps
    .filter((c) => c.status === 'ativo')
    .map((c) =>
      evaluateVehicleComponent(c, vehicle, odoAtual, { latestBatteryVolts }),
    )
  const retiredComps = vehicleComps.filter((c) => c.status === 'substituido')
  const evaluatedDocs = vehicleDocs.map((d) => evaluateVehicleDocument(d))
  const unified = buildUnifiedGarageAlerts(evaluated, activeComps, evaluatedDocs)
  const totalVencidos = unified.filter((a) => a.status === 'vencido').length
  const totalAtencao = unified.filter((a) => a.status === 'atencao').length
  const totalEmDia = unified.filter((a) => a.status === 'em_dia').length

  return {
    veiculo: vehicle.apelido,
    odometro_atual_km: odoAtual,
    modo_uso_severo: vehicle.modo_uso_severo,
    data_entrega: vehicle.data_entrega,
    ultima_tensao_bateria_volts: latestBatteryVolts,
    resumo: {
      total_registros: summary.totalRegistros,
      total_gasto: roundTo(summary.totalGasto, 2),
      custo_por_km: roundTo(summary.custoPorKm, 3),
      vencidos: totalVencidos,
      atencao: totalAtencao,
      em_dia: totalEmDia,
    },
    alertas_plano: evaluated.map((item) => ({
      nome: item.plan.nome,
      tipo_regra: item.plan.tipo_regra,
      status: item.statusLabel,
      motivo: item.reason,
      proximo_marco_km: item.nextMarcoKm,
      km_restantes: item.kmRestantes,
      proxima_data: item.proximaDataIso,
      dias_restantes: item.diasRestantes,
      reducao_severa_ativa: item.reducaoSeveraAtiva,
    })),
    pneus_e_componentes_ativos: activeComps.map((item) => ({
      tipo: getComponentTypeLabel(item.component.tipo_componente),
      posicao: getComponentPositionLabel(item.component.posicao),
      marca: item.component.marca,
      modelo: item.component.modelo,
      especificacao: item.component.especificacao,
      status: item.statusLabel,
      motivo: item.reason,
      km_rodados: item.kmRodados,
      km_restantes: item.kmRestantes,
      percentual_restante: item.percentualRestante,
      sulco_mm: item.component.sulco_atual_mm,
      dot: item.component.dot_codigo,
      validade_data: item.dataValidadeIso,
      em_garantia: item.emGarantia,
    })),
    historico_durabilidade_componentes: retiredComps.map((c) => {
      const stats = computeRetiredComponentStats(c)
      return {
        tipo: getComponentTypeLabel(c.tipo_componente),
        posicao: getComponentPositionLabel(c.posicao),
        marca: c.marca,
        modelo: c.modelo,
        km_duracao: stats.kmDuracao,
        meses_duracao: stats.mesesDuracao,
        custo_por_km: roundTo(stats.custoPorKm, 3),
        motivo_troca: c.motivo_troca,
      }
    }),
    seguro_e_documentos: evaluatedDocs.map((d) => ({
      tipo: getDocumentTypeLabel(d.document.tipo),
      titulo: d.document.titulo,
      entidade: d.document.entidade,
      telefone_emergencia: d.document.telefone_emergencia,
      status: d.statusLabel,
      vencimento: d.document.data_vencimento,
      dias_restantes: d.diasRestantes,
    })),
    ultimas_manutencoes: vehicleMaint.slice(0, 5).map((m) => ({
      data: m.data_realizacao,
      titulo: m.titulo,
      tipo: getMaintenanceTypeLabel(m.tipo),
      odo_km: m.odo_km,
      valor_total: roundTo(Number(m.valor_total), 2),
      oficina: m.oficina_nome,
      garantia_carimbada: m.garantia_carimbada,
    })),
  }
}

export function executeAssistantTool(
  name: string,
  args: Record<string, unknown>,
  ctx: AssistantDataContext,
): Record<string, unknown> {
  if (name === 'listar_veiculos_garagem') {
    return toolListarVeiculosGaragem(ctx)
  }
  if (name === 'analisar_ultimos_abastecimentos') {
    return toolAnalisarUltimosAbastecimentos(ctx, {
      veiculo_apelido: typeof args.veiculo_apelido === 'string' ? args.veiculo_apelido : null,
      quantidade: typeof args.quantidade === 'number' ? args.quantidade : null,
    })
  }
  if (name === 'analisar_periodo_ou_resumo') {
    return toolAnalisarPeriodoOuResumo(ctx, {
      veiculo_apelido: typeof args.veiculo_apelido === 'string' ? args.veiculo_apelido : null,
      periodo: typeof args.periodo === 'string' ? args.periodo : null,
      data_inicio: typeof args.data_inicio === 'string' ? args.data_inicio : null,
      data_fim: typeof args.data_fim === 'string' ? args.data_fim : null,
      tipo_combustivel: typeof args.tipo_combustivel === 'string' ? args.tipo_combustivel : null,
    })
  }
  if (name === 'comparar_postos_e_combustiveis') {
    return toolCompararPostosECombustiveis(ctx, {
      veiculo_apelido: typeof args.veiculo_apelido === 'string' ? args.veiculo_apelido : null,
      periodo: typeof args.periodo === 'string' ? args.periodo : null,
    })
  }
  if (name === 'comparar_veiculos') {
    return toolCompararVeiculos(ctx)
  }
  if (name === 'obter_resumo_viagens') {
    return toolObterResumoViagens(ctx, {
      veiculo_apelido: typeof args.veiculo_apelido === 'string' ? args.veiculo_apelido : null,
      titulo_viagem: typeof args.titulo_viagem === 'string' ? args.titulo_viagem : null,
    })
  }
  if (name === 'obter_status_manutencao') {
    return toolObterStatusManutencao(ctx, {
      veiculo_apelido: typeof args.veiculo_apelido === 'string' ? args.veiculo_apelido : null,
    })
  }
  return { erro: `Ferramenta desconhecida: ${name}` }
}

