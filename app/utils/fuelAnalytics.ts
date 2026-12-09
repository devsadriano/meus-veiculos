import { getFuelTypeLabel, type CalculatedFuelItem } from '~/utils/fuelCalculations'

export type AnalyticsPeriod = 'all' | '30d' | '90d' | '6m' | '12m' | 'ytd'

export const ANALYTICS_PERIOD_OPTIONS: ReadonlyArray<{
  value: AnalyticsPeriod
  label: string
}> = [
  { value: 'all', label: 'Tudo' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: '6m', label: '6 meses' },
  { value: '12m', label: '12 meses' },
  { value: 'ytd', label: 'Este ano' },
]

export interface VehicleAnalyticsInput {
  id: string
  apelido: string
  capacidade_tanque_litros: number
  reserva_litros: number | null
}

export interface AnalyticsLinePoint {
  id: string
  label: string
  fullDate: string
  value: number
  subtitle: string
  highlight: 'best' | 'worst' | 'consolidated' | 'normal'
}

export interface MonthlyAggregate {
  key: string
  label: string
  fullLabel: string
  totalGasto: number
  totalLitros: number
  totalDistanciaKm: number
  count: number
}

export interface FuelTypeBreakdown {
  key: string
  label: string
  count: number
  totalLitros: number
  totalGasto: number
  mediaKmPorL: number | null
  custoPorKm: number | null
  shareLitrosPct: number
  isMostEconomical: boolean
}

export interface StationRankingItem {
  name: string
  visits: number
  avgPricePerLiter: number | null
  avgKmPorL: number | null
  totalGasto: number
  totalLitros: number
}

export interface AnalyticsRecordEntry {
  value: number
  dateLabel: string
  station: string
}

export interface VehicleAnalyticsResult {
  period: AnalyticsPeriod
  availableFuelTypes: Array<{ value: string; label: string }>
  totalRegistros: number
  totalAbastecimentos: number
  mediaKmPorL: number | null
  mediaLPor100Km: number | null
  tendenciaKmPorL: number | null
  autonomiaTotalKm: number | null
  autonomiaAteReservaKm: number | null
  custoMedioPorKm: number | null
  ultimoCustoPorKm: number | null
  gastoMedioMensal: number
  gastoMedioPorAbastecimento: number | null
  kmPorDia: number | null
  kmPorMes: number | null
  intervaloMedioDias: number | null
  totalGasto: number
  totalLitros: number
  distanciaMedidaKm: number
  records: {
    bestConsumption: AnalyticsRecordEntry | null
    worstConsumption: AnalyticsRecordEntry | null
    lowestPrice: AnalyticsRecordEntry | null
    highestPrice: AnalyticsRecordEntry | null
    longestTrip: AnalyticsRecordEntry | null
  }
  consumptionSeries: AnalyticsLinePoint[]
  priceSeries: AnalyticsLinePoint[]
  avgPricePerLiter: number | null
  priceVariationPct: number | null
  costPerKmSeries: AnalyticsLinePoint[]
  monthlySeries: MonthlyAggregate[]
  fuelBreakdown: FuelTypeBreakdown[]
  stationRanking: StationRankingItem[]
}

const MONTH_SHORT_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

function formatShortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}

function formatFullDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yyyy = date.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}

function resolvePeriodStartMs(period: AnalyticsPeriod, now: Date): number | null {
  if (period === 'all') {
    return null
  }
  const base = new Date(now.getTime())
  if (period === '30d') {
    base.setDate(base.getDate() - 30)
    return base.getTime()
  }
  if (period === '90d') {
    base.setDate(base.getDate() - 90)
    return base.getTime()
  }
  if (period === '6m') {
    base.setMonth(base.getMonth() - 6)
    return base.getTime()
  }
  if (period === '12m') {
    base.setMonth(base.getMonth() - 12)
    return base.getTime()
  }
  // ytd
  return new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime()
}

export function computeVehicleAnalytics(
  calculatedItems: CalculatedFuelItem[],
  vehicle: VehicleAnalyticsInput,
  options?: {
    period?: AnalyticsPeriod
    fuelType?: string | null
    now?: Date
  },
): VehicleAnalyticsResult {
  const period = options?.period ?? 'all'
  const fuelType = options?.fuelType ?? null
  const now = options?.now ?? new Date()

  const vehicleItems = calculatedItems.filter((item) => item.entry.veiculo_id === vehicle.id)

  const fuelTypeMap = new Map<string, string>()
  for (const item of vehicleItems) {
    if (item.isMarcoInicial) {
      continue
    }
    const rawFuel = item.entry.tipo_combustivel
    if (rawFuel) {
      const label = getFuelTypeLabel(rawFuel) ?? rawFuel
      fuelTypeMap.set(rawFuel, label)
    }
  }
  const availableFuelTypes = Array.from(fuelTypeMap.entries()).map(([value, label]) => ({
    value,
    label,
  }))

  const startMs = resolvePeriodStartMs(period, now)
  const periodFiltered = vehicleItems.filter((item) => {
    if (startMs === null) {
      return true
    }
    const ms = new Date(item.entry.data_hora).getTime()
    return Number.isFinite(ms) && ms >= startMs
  })

  const filtered = fuelType
    ? periodFiltered.filter((item) => item.entry.tipo_combustivel === fuelType)
    : periodFiltered

  const refuels = filtered.filter((item) => !item.isMarcoInicial)

  let totalGasto = 0
  let totalLitros = 0
  let distanciaMedidaKm = 0
  let litrosConsolidadosTotal = 0
  let valorConsolidadoTotal = 0
  let ultimoCustoPorKm: number | null = null

  const validConsumptionItems: CalculatedFuelItem[] = []
  const validPriceItems: CalculatedFuelItem[] = []

  for (const item of filtered) {
    const valor = Number(item.entry.valor_pago) || 0
    totalGasto += valor

    if (item.entry.litros !== null && Number(item.entry.litros) > 0) {
      totalLitros += Number(item.entry.litros)
    }

    if (item.entry.preco_litro !== null && Number(item.entry.preco_litro) > 0) {
      validPriceItems.push(item)
    }

    if (
      item.kmPorLitro !== null &&
      item.distanciaKm !== null &&
      item.litrosConsolidados !== null &&
      item.litrosConsolidados > 0
    ) {
      validConsumptionItems.push(item)
      distanciaMedidaKm += item.distanciaKm
      litrosConsolidadosTotal += item.litrosConsolidados
      valorConsolidadoTotal += item.valorConsolidado ?? valor
      if (item.custoPorKm !== null) {
        ultimoCustoPorKm = item.custoPorKm
      }
    }
  }

  const mediaKmPorL =
    distanciaMedidaKm > 0 && litrosConsolidadosTotal > 0
      ? distanciaMedidaKm / litrosConsolidadosTotal
      : null

  const mediaLPor100Km = mediaKmPorL !== null && mediaKmPorL > 0 ? 100 / mediaKmPorL : null

  const custoMedioPorKm =
    distanciaMedidaKm > 0 && valorConsolidadoTotal > 0
      ? valorConsolidadoTotal / distanciaMedidaKm
      : null

  let tendenciaKmPorL: number | null = null
  if (mediaKmPorL !== null && validConsumptionItems.length >= 4) {
    const lastThree = validConsumptionItems.slice(-3)
    const dist3 = lastThree.reduce((acc, it) => acc + (it.distanciaKm ?? 0), 0)
    const lit3 = lastThree.reduce((acc, it) => acc + (it.litrosConsolidados ?? 0), 0)
    if (dist3 > 0 && lit3 > 0) {
      tendenciaKmPorL = dist3 / lit3 - mediaKmPorL
    }
  }

  const capL = Number(vehicle.capacidade_tanque_litros)
  const resL = vehicle.reserva_litros !== null ? Number(vehicle.reserva_litros) : null

  const autonomiaTotalKm = mediaKmPorL !== null && capL > 0 ? capL * mediaKmPorL : null
  const autonomiaAteReservaKm =
    mediaKmPorL !== null && resL !== null && capL > resL ? (capL - resL) * mediaKmPorL : null

  const validTimestamps = filtered
    .map((item) => new Date(item.entry.data_hora).getTime())
    .filter((ms) => Number.isFinite(ms))

  const minMs = validTimestamps.length > 0 ? Math.min(...validTimestamps) : null
  const maxMs = validTimestamps.length > 0 ? Math.max(...validTimestamps) : null
  const spanDays =
    minMs !== null && maxMs !== null && maxMs > minMs
      ? (maxMs - minMs) / (1000 * 60 * 60 * 24)
      : 0
  const monthsSpan = Math.max(1, spanDays / 30.4375)

  const gastoMedioMensal = totalGasto / monthsSpan
  const gastoMedioPorAbastecimento =
    refuels.length > 0
      ? refuels.reduce((acc, it) => acc + (Number(it.entry.valor_pago) || 0), 0) / refuels.length
      : null

  const kmPorDia = distanciaMedidaKm > 0 && spanDays >= 1 ? distanciaMedidaKm / spanDays : null
  const kmPorMes = distanciaMedidaKm > 0 ? distanciaMedidaKm / monthsSpan : null

  let intervaloMedioDias: number | null = null
  if (refuels.length >= 2) {
    const refuelMs = refuels
      .map((it) => new Date(it.entry.data_hora).getTime())
      .filter((ms) => Number.isFinite(ms))
    if (refuelMs.length >= 2) {
      const diffDays = (refuelMs[refuelMs.length - 1]! - refuelMs[0]!) / (1000 * 60 * 60 * 24)
      intervaloMedioDias = diffDays / (refuelMs.length - 1)
    }
  }

  // Recordes e extremos
  let bestItem: CalculatedFuelItem | null = null
  let worstItem: CalculatedFuelItem | null = null
  let longestTripItem: CalculatedFuelItem | null = null

  for (const item of validConsumptionItems) {
    if (bestItem === null || (item.kmPorLitro ?? 0) > (bestItem.kmPorLitro ?? 0)) {
      bestItem = item
    }
    if (worstItem === null || (item.kmPorLitro ?? Infinity) < (worstItem.kmPorLitro ?? Infinity)) {
      worstItem = item
    }
    if (longestTripItem === null || (item.distanciaKm ?? 0) > (longestTripItem.distanciaKm ?? 0)) {
      longestTripItem = item
    }
  }

  let lowestPriceItem: CalculatedFuelItem | null = null
  let highestPriceItem: CalculatedFuelItem | null = null

  for (const item of validPriceItems) {
    const price = Number(item.entry.preco_litro)
    if (lowestPriceItem === null || price < Number(lowestPriceItem.entry.preco_litro)) {
      lowestPriceItem = item
    }
    if (highestPriceItem === null || price > Number(highestPriceItem.entry.preco_litro)) {
      highestPriceItem = item
    }
  }

  const toRecord = (item: CalculatedFuelItem | null, value: number | null): AnalyticsRecordEntry | null => {
    if (!item || value === null) {
      return null
    }
    return {
      value,
      dateLabel: formatFullDate(item.entry.data_hora),
      station: item.entry.posto_nome?.trim() || 'Posto não informado',
    }
  }

  // Série 1: Evolução do consumo (km/L)
  const consumptionSeries: AnalyticsLinePoint[] = validConsumptionItems.map((item) => {
    const val = item.kmPorLitro ?? 0
    let highlight: AnalyticsLinePoint['highlight'] = 'normal'
    if (bestItem && item.entry.id === bestItem.entry.id) {
      highlight = 'best'
    } else if (worstItem && validConsumptionItems.length > 1 && item.entry.id === worstItem.entry.id) {
      highlight = 'worst'
    } else if (item.consolidouRegistros) {
      highlight = 'consolidated'
    }

    const station = item.entry.posto_nome?.trim() || 'Posto não informado'
    const dist = item.distanciaKm ?? 0
    const lit = item.litrosConsolidados ?? 0

    return {
      id: item.entry.id,
      label: formatShortDate(item.entry.data_hora),
      fullDate: formatFullDate(item.entry.data_hora),
      value: val,
      subtitle: `+${dist.toLocaleString('pt-BR')} km · ${lit.toFixed(2).replace('.', ',')} L · ${station}`,
      highlight,
    }
  })

  // Série 2: Preço por litro (R$/L)
  const priceSeries: AnalyticsLinePoint[] = validPriceItems.map((item) => {
    const price = Number(item.entry.preco_litro)
    const station = item.entry.posto_nome?.trim() || 'Posto não informado'
    const fuelLabel = getFuelTypeLabel(item.entry.tipo_combustivel)
    let highlight: AnalyticsLinePoint['highlight'] = 'normal'
    if (lowestPriceItem && item.entry.id === lowestPriceItem.entry.id) {
      highlight = 'best'
    } else if (highestPriceItem && validPriceItems.length > 1 && item.entry.id === highestPriceItem.entry.id) {
      highlight = 'worst'
    }

    return {
      id: item.entry.id,
      label: formatShortDate(item.entry.data_hora),
      fullDate: formatFullDate(item.entry.data_hora),
      value: price,
      subtitle: fuelLabel ? `${fuelLabel} · ${station}` : station,
      highlight,
    }
  })

  const avgPricePerLiter =
    validPriceItems.length > 0
      ? validPriceItems.reduce((acc, it) => acc + Number(it.entry.preco_litro), 0) / validPriceItems.length
      : null

  let priceVariationPct: number | null = null
  if (validPriceItems.length >= 2) {
    const firstP = Number(validPriceItems[0]!.entry.preco_litro)
    const lastP = Number(validPriceItems[validPriceItems.length - 1]!.entry.preco_litro)
    if (firstP > 0) {
      priceVariationPct = ((lastP - firstP) / firstP) * 100
    }
  }

  // Série 3: Custo por km (R$/km)
  const costPerKmSeries: AnalyticsLinePoint[] = validConsumptionItems
    .filter((item) => item.custoPorKm !== null)
    .map((item) => {
      const val = item.custoPorKm ?? 0
      const station = item.entry.posto_nome?.trim() || 'Posto não informado'
      const dist = item.distanciaKm ?? 0
      const spent = item.valorConsolidado ?? Number(item.entry.valor_pago)
      return {
        id: item.entry.id,
        label: formatShortDate(item.entry.data_hora),
        fullDate: formatFullDate(item.entry.data_hora),
        value: val,
        subtitle: `R$ ${spent.toFixed(2).replace('.', ',')} em +${dist.toLocaleString('pt-BR')} km · ${station}`,
        highlight: item.consolidouRegistros ? 'consolidated' : 'normal',
      }
    })

  // Série 4: Agregação mensal
  const monthlyMap = new Map<string, MonthlyAggregate>()
  for (const item of filtered) {
    const date = new Date(item.entry.data_hora)
    if (Number.isNaN(date.getTime())) {
      continue
    }
    const year = date.getFullYear()
    const monthIdx = date.getMonth()
    const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}`

    let bucket = monthlyMap.get(key)
    if (!bucket) {
      const shortMonth = MONTH_SHORT_PT[monthIdx] ?? ''
      const fullMonth = MONTH_FULL_PT[monthIdx] ?? ''
      bucket = {
        key,
        label: `${shortMonth}/${String(year).slice(-2)}`,
        fullLabel: `${fullMonth} de ${year}`,
        totalGasto: 0,
        totalLitros: 0,
        totalDistanciaKm: 0,
        count: 0,
      }
      monthlyMap.set(key, bucket)
    }

    bucket.totalGasto += Number(item.entry.valor_pago) || 0
    if (item.entry.litros !== null && Number(item.entry.litros) > 0) {
      bucket.totalLitros += Number(item.entry.litros)
    }
    if (item.distanciaKm !== null && item.distanciaKm > 0) {
      bucket.totalDistanciaKm += item.distanciaKm
    }
    if (!item.isMarcoInicial) {
      bucket.count += 1
    }
  }

  const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key))

  // Comparativo por combustível (compras no combustível pago na bomba; eficiência no combustível efetivamente queimado no ciclo)
  interface FuelAcc {
    key: string
    label: string
    count: number
    totalLitros: number
    totalGasto: number
    distSum: number
    litConsSum: number
    valConsSum: number
  }
  const fuelMap = new Map<string, FuelAcc>()

  const getOrCreateFuelBucket = (key: string): FuelAcc => {
    let acc = fuelMap.get(key)
    if (!acc) {
      const label =
        key === 'mistura'
          ? 'Mistura / Transição'
          : key === 'nao_informado'
            ? 'Não classificado'
            : (getFuelTypeLabel(key) ?? key)
      acc = {
        key,
        label,
        count: 0,
        totalLitros: 0,
        totalGasto: 0,
        distSum: 0,
        litConsSum: 0,
        valConsSum: 0,
      }
      fuelMap.set(key, acc)
    }
    return acc
  }

  for (const item of refuels) {
    const purchasedKey = item.entry.tipo_combustivel || 'nao_informado'
    const purchaseBucket = getOrCreateFuelBucket(purchasedKey)
    purchaseBucket.count += 1
    purchaseBucket.totalGasto += Number(item.entry.valor_pago) || 0
    if (item.entry.litros !== null && Number(item.entry.litros) > 0) {
      purchaseBucket.totalLitros += Number(item.entry.litros)
    }

    if (
      item.kmPorLitro !== null &&
      item.distanciaKm !== null &&
      item.litrosConsolidados !== null &&
      item.litrosConsolidados > 0
    ) {
      const burnedKey = item.combustivelConsumido || purchasedKey
      const burnedBucket = getOrCreateFuelBucket(burnedKey)
      burnedBucket.distSum += item.distanciaKm
      burnedBucket.litConsSum += item.litrosConsolidados
      burnedBucket.valConsSum +=
        item.valorCombustivelQueimado ?? item.valorConsolidado ?? Number(item.entry.valor_pago)
    }
  }

  const refuelsTotalLitros = refuels.reduce(
    (acc, it) => acc + (it.entry.litros !== null ? Number(it.entry.litros) : 0),
    0,
  )

  const fuelBreakdownRaw: FuelTypeBreakdown[] = Array.from(fuelMap.values())
    .map((acc) => {
      const media = acc.distSum > 0 && acc.litConsSum > 0 ? acc.distSum / acc.litConsSum : null
      const custo = acc.distSum > 0 && acc.valConsSum > 0 ? acc.valConsSum / acc.distSum : null
      const share = refuelsTotalLitros > 0 ? (acc.totalLitros / refuelsTotalLitros) * 100 : 0
      return {
        key: acc.key,
        label: acc.label,
        count: acc.count,
        totalLitros: acc.totalLitros,
        totalGasto: acc.totalGasto,
        mediaKmPorL: media,
        custoPorKm: custo,
        shareLitrosPct: share,
        isMostEconomical: false,
      }
    })
    .sort((a, b) => b.totalLitros - a.totalLitros)

  const classifiedWithCost = fuelBreakdownRaw.filter(
    (item) => item.key !== 'nao_informado' && item.key !== 'mistura' && item.custoPorKm !== null,
  )
  if (classifiedWithCost.length >= 2) {
    let bestKey: string | null = null
    let bestCost = Number.POSITIVE_INFINITY
    for (const item of classifiedWithCost) {
      if (item.custoPorKm !== null && item.custoPorKm < bestCost) {
        bestCost = item.custoPorKm
        bestKey = item.key
      }
    }
    if (bestKey) {
      for (const item of fuelBreakdownRaw) {
        if (item.key === bestKey) {
          item.isMostEconomical = true
        }
      }
    }
  }

  // Ranking de postos
  interface StationAcc {
    name: string
    visits: number
    priceSum: number
    priceCount: number
    distSum: number
    litConsSum: number
    totalGasto: number
    totalLitros: number
  }
  const stationMap = new Map<string, StationAcc>()

  for (const item of refuels) {
    const rawName = item.entry.posto_nome?.trim()
    if (!rawName) {
      continue
    }
    const key = rawName.toLowerCase()
    let acc = stationMap.get(key)
    if (!acc) {
      acc = {
        name: rawName,
        visits: 0,
        priceSum: 0,
        priceCount: 0,
        distSum: 0,
        litConsSum: 0,
        totalGasto: 0,
        totalLitros: 0,
      }
      stationMap.set(key, acc)
    }

    acc.name = rawName
    acc.visits += 1
    acc.totalGasto += Number(item.entry.valor_pago) || 0
    if (item.entry.litros !== null && Number(item.entry.litros) > 0) {
      acc.totalLitros += Number(item.entry.litros)
    }
    if (item.entry.preco_litro !== null && Number(item.entry.preco_litro) > 0) {
      acc.priceSum += Number(item.entry.preco_litro)
      acc.priceCount += 1
    }
    if (
      item.kmPorLitro !== null &&
      item.distanciaKm !== null &&
      item.litrosConsolidados !== null &&
      item.litrosConsolidados > 0
    ) {
      acc.distSum += item.distanciaKm
      acc.litConsSum += item.litrosConsolidados
    }
  }

  const stationRanking: StationRankingItem[] = Array.from(stationMap.values())
    .map((acc) => ({
      name: acc.name,
      visits: acc.visits,
      avgPricePerLiter: acc.priceCount > 0 ? acc.priceSum / acc.priceCount : null,
      avgKmPorL: acc.distSum > 0 && acc.litConsSum > 0 ? acc.distSum / acc.litConsSum : null,
      totalGasto: acc.totalGasto,
      totalLitros: acc.totalLitros,
    }))
    .sort((a, b) => {
      if (b.visits !== a.visits) {
        return b.visits - a.visits
      }
      return b.totalGasto - a.totalGasto
    })

  return {
    period,
    availableFuelTypes,
    totalRegistros: filtered.length,
    totalAbastecimentos: refuels.length,
    mediaKmPorL,
    mediaLPor100Km,
    tendenciaKmPorL,
    autonomiaTotalKm,
    autonomiaAteReservaKm,
    custoMedioPorKm,
    ultimoCustoPorKm,
    gastoMedioMensal,
    gastoMedioPorAbastecimento,
    kmPorDia,
    kmPorMes,
    intervaloMedioDias,
    totalGasto,
    totalLitros,
    distanciaMedidaKm,
    records: {
      bestConsumption: toRecord(bestItem, bestItem?.kmPorLitro ?? null),
      worstConsumption: toRecord(worstItem, worstItem?.kmPorLitro ?? null),
      lowestPrice: toRecord(
        lowestPriceItem,
        lowestPriceItem?.entry.preco_litro !== null && lowestPriceItem?.entry.preco_litro !== undefined
          ? Number(lowestPriceItem.entry.preco_litro)
          : null,
      ),
      highestPrice: toRecord(
        highestPriceItem,
        highestPriceItem?.entry.preco_litro !== null && highestPriceItem?.entry.preco_litro !== undefined
          ? Number(highestPriceItem.entry.preco_litro)
          : null,
      ),
      longestTrip: toRecord(longestTripItem, longestTripItem?.distanciaKm ?? null),
    },
    consumptionSeries,
    priceSeries,
    avgPricePerLiter,
    priceVariationPct,
    costPerKmSeries,
    monthlySeries,
    fuelBreakdown: fuelBreakdownRaw,
    stationRanking,
  }
}

