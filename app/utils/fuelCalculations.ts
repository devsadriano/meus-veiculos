import type { Tables } from '~/types/database.types'

export type FuelEntryRecord = Pick<
  Tables<'abastecimentos'>,
  | 'id'
  | 'veiculo_id'
  | 'data_hora'
  | 'odo_km'
  | 'litros'
  | 'preco_litro'
  | 'valor_pago'
  | 'tanque_cheio'
  | 'tipo_combustivel'
  | 'falta_painel'
  | 'posto_nome'
  | 'observacoes'
  | 'foto_bomba_url'
  | 'foto_painel_url'
  | 'sync_status'
  | 'created_at'
> &
  Partial<
    Pick<
      Tables<'abastecimentos'>,
      'pressao_dianteiro_psi' | 'pressao_traseiro_psi' | 'bateria_volts' | 'avg_painel' | 'viagem_id' | 'parada_id'
    >
  >

export interface VehicleCapacityInfo {
  id: string
  apelido: string
  tipo: string
  capacidade_tanque_litros: number
  combustiveis_aceitos?: readonly string[] | null
}

export interface CalculatedFuelItem {
  entry: FuelEntryRecord
  distanciaKm: number | null
  litrosConsolidados: number | null
  valorConsolidado: number | null
  valorCombustivelQueimado: number | null
  kmPorLitro: number | null
  lPor100Km: number | null
  custoPorKm: number | null
  consolidouRegistros: boolean
  isMarcoInicial: boolean
  combustivelConsumido: string | null
  isMisturaCombustivel: boolean
  trocaCombustivel: boolean
  odoInconsistente: boolean
}

export interface VehicleFuelSummary {
  totalRegistros: number
  ultimoOdoKm: number | null
  primeiroOdoKm: number | null
  distanciaTotalKm: number
  totalLitros: number
  totalGasto: number
  mediaGeralKmPorL: number | null
  custoMedioPorKm: number | null
  ultimoConsumoKmPorL: number | null
  pendentesFaltaPainel: number
  temParcialPendente: boolean
}

export interface FuelValidationInput {
  litros: number | null
  preco_litro: number | null
  valor_pago: number | null
  odo_km: number | null
  falta_painel: boolean
  tanque_cheio: boolean
  tipo_combustivel?: string | null
}

export interface FuelValidationContext {
  nextOdoKm?: number | null
  targetDateIso?: string | null
  now?: Date
  existingEntries?: FuelEntryRecord[]
  excludeEntryId?: string | null
  lastPriceForFuel?: number | null
  previewKmPorLitro?: number | null
  previewDistanceKm?: number | null
  previewNextDistanceKm?: number | null
  previewNextKmPorLitro?: number | null
  pendingCount?: number
}

export interface FuelValidationResult {
  isValid: boolean
  errors: string[]
  warnings: string[]
  odoError: string | null
  isLateEntryOdoHint: boolean
  odoEqualWarning: string | null
  unrealisticConsumptionWarning: string | null
  pricePerLiterWarning: string | null
  futureDateWarning: string | null
  possibleDuplicateWarning: string | null
  priceMismatch: boolean
  expectedValorPago: number | null
  tankIncompatible: boolean
  maxTankLiters: number
  compatibleVehicles: VehicleCapacityInfo[]
  fuelIncompatible: boolean
  fuelCompatibleVehicles: VehicleCapacityInfo[]
  maxReasonableDistanceKm: number
}

export interface ChronologicalOdoBounds {
  prevOdoKm: number | null
  nextOdoKm: number | null
  anchorOdoKm: number | null
  pendingLiters: number
  pendingCost: number
  pendingCount: number
  nextEntryLitros: number | null
  nextEntryValorPago: number | null
  nextEntryTanqueCheio: boolean
  nextEntryFaltaPainel: boolean
}

export interface FuelPreviewEstimate {
  distanciaKm: number | null
  kmPorLitro: number | null
  custoPorKm: number | null
  consolidouRegistros: boolean
  nextSegmentDistanceKm: number | null
  nextSegmentKmPorLitro: number | null
}

export type FuelType = 'gasolina_comum' | 'gasolina_aditivada' | 'gasolina_premium' | 'etanol'

export const DEFAULT_GASOLINE_FUELS: FuelType[] = [
  'gasolina_comum',
  'gasolina_aditivada',
  'gasolina_premium',
]

export const FLEX_FUELS: FuelType[] = [
  'gasolina_comum',
  'gasolina_aditivada',
  'gasolina_premium',
  'etanol',
]

export const FUEL_TYPE_OPTIONS: ReadonlyArray<{
  value: FuelType
  label: string
  shortLabel: string
}> = [
  { value: 'gasolina_comum', label: 'Gasolina Comum', shortLabel: 'Gas. Comum' },
  { value: 'gasolina_aditivada', label: 'Gasolina Aditivada', shortLabel: 'Gas. Aditivada' },
  { value: 'gasolina_premium', label: 'Gasolina Premium', shortLabel: 'Gas. Premium' },
  { value: 'etanol', label: 'Etanol', shortLabel: 'Etanol' },
]

export function getAcceptedFuelTypes(
  vehicle?: { combustiveis_aceitos?: readonly string[] | null } | null,
): FuelType[] {
  const raw = vehicle?.combustiveis_aceitos
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...DEFAULT_GASOLINE_FUELS]
  }
  const valid = raw.filter((val): val is FuelType =>
    FUEL_TYPE_OPTIONS.some((opt) => opt.value === val),
  )
  return valid.length > 0 ? valid : [...DEFAULT_GASOLINE_FUELS]
}

export function isFuelAcceptedByVehicle(
  fuel: string | null | undefined,
  vehicle?: { combustiveis_aceitos?: readonly string[] | null } | null,
): boolean {
  if (!fuel) {
    return true
  }
  return getAcceptedFuelTypes(vehicle).includes(fuel as FuelType)
}

export function getFuelTypeLabel(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }
  const found = FUEL_TYPE_OPTIONS.find((opt) => opt.value === value)
  return found ? found.label : value
}

export type FuelTriangleField = 'preco_litro' | 'valor_pago' | 'litros'

export interface FuelTriangleState {
  preco_litro: number | null
  valor_pago: number | null
  litros: number | null
  autoField: FuelTriangleField | null
}

function isPositiveNumber(val: number | null): val is number {
  return val !== null && Number.isFinite(val) && val > 0
}

export function recalculateFuelTriangle(
  changedField: FuelTriangleField,
  values: { preco_litro: number | null; valor_pago: number | null; litros: number | null },
  autoField: FuelTriangleField | null,
): FuelTriangleState {
  let precoLitro = values.preco_litro
  let valorPago = values.valor_pago
  let litros = values.litros
  let nextAutoField: FuelTriangleField | null = autoField === changedField ? null : autoField

  if (changedField === 'valor_pago') {
    if (isPositiveNumber(precoLitro) && isPositiveNumber(valorPago)) {
      litros = Number((valorPago / precoLitro).toFixed(3))
      nextAutoField = 'litros'
    } else if (isPositiveNumber(litros) && isPositiveNumber(valorPago)) {
      precoLitro = Number((valorPago / litros).toFixed(3))
      nextAutoField = 'preco_litro'
    }
  } else if (changedField === 'preco_litro') {
    if (
      isPositiveNumber(valorPago) &&
      isPositiveNumber(precoLitro) &&
      (!isPositiveNumber(litros) || autoField === 'litros')
    ) {
      litros = Number((valorPago / precoLitro).toFixed(3))
      nextAutoField = 'litros'
    } else if (isPositiveNumber(litros) && isPositiveNumber(precoLitro)) {
      valorPago = Number((litros * precoLitro).toFixed(2))
      nextAutoField = 'valor_pago'
    } else if (isPositiveNumber(valorPago) && isPositiveNumber(precoLitro)) {
      litros = Number((valorPago / precoLitro).toFixed(3))
      nextAutoField = 'litros'
    }
  } else if (changedField === 'litros') {
    if (isPositiveNumber(precoLitro) && isPositiveNumber(litros)) {
      valorPago = Number((litros * precoLitro).toFixed(2))
      nextAutoField = 'valor_pago'
    } else if (isPositiveNumber(valorPago) && isPositiveNumber(litros)) {
      precoLitro = Number((valorPago / litros).toFixed(3))
      nextAutoField = 'preco_litro'
    }
  }

  return {
    preco_litro: precoLitro,
    valor_pago: valorPago,
    litros,
    autoField: nextAutoField,
  }
}

export function parsePtBrNumber(raw: string): number | null {
  let cleaned = raw.trim().replace(/\s+/g, '')
  if (!cleaned) {
    return null
  }
  if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.')
  } else {
    cleaned = cleaned.replace(',', '.')
  }
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}

/**
 * Converte o odômetro digitado aceitando separador de milhar brasileiro
 * (ex.: "4.650" → 4650 km, "12.345" → 12345 km).
 */
export function parseOdoKmInput(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s+/g, '')
  if (!trimmed) {
    return null
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(trimmed)) {
    const intVal = Number(trimmed.replace(/\./g, ''))
    return Number.isFinite(intVal) ? Math.round(intVal) : null
  }
  const parsed = parsePtBrNumber(trimmed)
  return parsed !== null ? Math.round(parsed) : null
}

function compareEntriesChronologically(a: FuelEntryRecord, b: FuelEntryRecord): number {
  const timeA = new Date(a.data_hora).getTime()
  const timeB = new Date(b.data_hora).getTime()

  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
    return timeA - timeB
  }

  const odoA = a.odo_km ?? Number.POSITIVE_INFINITY
  const odoB = b.odo_km ?? Number.POSITIVE_INFINITY
  if (odoA !== odoB) {
    return odoA - odoB
  }

  return a.created_at.localeCompare(b.created_at)
}

export function calculateFuelHistory(
  entries: FuelEntryRecord[],
  vehicleId: string,
): { items: CalculatedFuelItem[]; summary: VehicleFuelSummary } {
  const sorted = entries
    .filter((entry) => entry.veiculo_id === vehicleId)
    .slice()
    .sort(compareEntriesChronologically)

  const items: CalculatedFuelItem[] = []

  let lastAnchorOdoKm: number | null = null
  let lastAnchorFuelType: string | null = null
  let lastAnchorPricePerLiter: number | null = null
  let pendingLiters = 0
  let pendingCost = 0
  let pendingCount = 0
  const pendingFuelTypes = new Set<string>()

  let primeiroOdoKm: number | null = null
  let ultimoOdoKm: number | null = null
  let totalLitros = 0
  let totalGasto = 0
  let consolidatedDistanceKm = 0
  let consolidatedLiters = 0
  let consolidatedCost = 0
  let ultimoConsumoKmPorL: number | null = null
  let pendentesFaltaPainel = 0

  for (const entry of sorted) {
    const valorPago = Number(entry.valor_pago) || 0
    const litros = entry.litros !== null ? Number(entry.litros) : null
    const odoKm = entry.odo_km !== null ? Number(entry.odo_km) : null
    const isMarcoInicial = litros === null

    totalGasto += valorPago
    if (litros !== null && litros > 0) {
      totalLitros += litros
    }

    if (odoKm !== null) {
      if (primeiroOdoKm === null) {
        primeiroOdoKm = odoKm
      }
      if (ultimoOdoKm === null || odoKm > ultimoOdoKm) {
        ultimoOdoKm = odoKm
      }
    }

    const faltaPainel = entry.falta_painel || odoKm === null
    if (faltaPainel && !isMarcoInicial) {
      pendentesFaltaPainel += 1
    }

    if (isMarcoInicial) {
      if (odoKm !== null) {
        lastAnchorOdoKm = odoKm
      }
      lastAnchorFuelType = entry.tipo_combustivel ?? null
      lastAnchorPricePerLiter =
        entry.preco_litro !== null && Number(entry.preco_litro) > 0 ? Number(entry.preco_litro) : null
      pendingFuelTypes.clear()
      items.push({
        entry,
        distanciaKm: null,
        litrosConsolidados: null,
        valorConsolidado: null,
        valorCombustivelQueimado: null,
        kmPorLitro: null,
        lPor100Km: null,
        custoPorKm: null,
        consolidouRegistros: false,
        isMarcoInicial: true,
        combustivelConsumido: null,
        isMisturaCombustivel: false,
        trocaCombustivel: false,
        odoInconsistente: false,
      })
      continue
    }

    // Sem painel válido ou tanque parcial: acumula para consolidar no próximo tanque cheio com odômetro
    if (faltaPainel || !entry.tanque_cheio || litros === null || litros <= 0 || odoKm === null) {
      const odoInconsistente =
        !faltaPainel && odoKm !== null && lastAnchorOdoKm !== null && odoKm < lastAnchorOdoKm
      if (litros !== null && litros > 0) {
        pendingLiters += litros
      }
      pendingCost += valorPago
      pendingCount += 1
      if (entry.tipo_combustivel) {
        pendingFuelTypes.add(entry.tipo_combustivel)
      }

      items.push({
        entry,
        distanciaKm: null,
        litrosConsolidados: null,
        valorConsolidado: null,
        valorCombustivelQueimado: null,
        kmPorLitro: null,
        lPor100Km: null,
        custoPorKm: null,
        consolidouRegistros: false,
        isMarcoInicial: false,
        combustivelConsumido: null,
        isMisturaCombustivel: false,
        trocaCombustivel: false,
        odoInconsistente,
      })
      continue
    }

    let distanciaKm: number | null = null
    let litrosConsolidados: number | null = null
    let valorConsolidado: number | null = null
    let valorCombustivelQueimado: number | null = null
    let kmPorLitro: number | null = null
    let lPor100Km: number | null = null
    let custoPorKm: number | null = null
    let consolidouRegistros = false
    let combustivelConsumido: string | null = null
    let isMisturaCombustivel = false
    let trocaCombustivel = false
    const odoInconsistente = lastAnchorOdoKm !== null && odoKm < lastAnchorOdoKm

    if (lastAnchorOdoKm !== null && odoKm > lastAnchorOdoKm) {
      distanciaKm = odoKm - lastAnchorOdoKm
      litrosConsolidados = pendingLiters + litros
      valorConsolidado = pendingCost + valorPago
      consolidouRegistros = pendingCount > 0

      const cycleFuels = new Set<string>()
      if (lastAnchorFuelType) {
        cycleFuels.add(lastAnchorFuelType)
      }
      for (const pf of pendingFuelTypes) {
        cycleFuels.add(pf)
      }
      if (cycleFuels.size === 0 && entry.tipo_combustivel) {
        cycleFuels.add(entry.tipo_combustivel)
      }

      if (cycleFuels.size > 1) {
        isMisturaCombustivel = true
        combustivelConsumido = 'mistura'
      } else if (cycleFuels.size === 1) {
        combustivelConsumido = Array.from(cycleFuels)[0] ?? null
      }

      trocaCombustivel = Boolean(
        lastAnchorFuelType && entry.tipo_combustivel && lastAnchorFuelType !== entry.tipo_combustivel,
      )

      if (
        trocaCombustivel &&
        !consolidouRegistros &&
        lastAnchorPricePerLiter !== null &&
        litrosConsolidados > 0
      ) {
        valorCombustivelQueimado = litrosConsolidados * lastAnchorPricePerLiter
      } else {
        valorCombustivelQueimado = valorConsolidado
      }

      if (litrosConsolidados > 0) {
        kmPorLitro = distanciaKm / litrosConsolidados
        lPor100Km = (litrosConsolidados / distanciaKm) * 100
        ultimoConsumoKmPorL = kmPorLitro
      }
      custoPorKm = valorConsolidado / distanciaKm

      consolidatedDistanceKm += distanciaKm
      consolidatedLiters += litrosConsolidados
      consolidatedCost += valorConsolidado
    }

    lastAnchorOdoKm = odoKm
    if (entry.tipo_combustivel) {
      lastAnchorFuelType = entry.tipo_combustivel
    }
    if (entry.preco_litro !== null && Number(entry.preco_litro) > 0) {
      lastAnchorPricePerLiter = Number(entry.preco_litro)
    }
    pendingLiters = 0
    pendingCost = 0
    pendingCount = 0
    pendingFuelTypes.clear()

    items.push({
      entry,
      distanciaKm,
      litrosConsolidados,
      valorConsolidado,
      valorCombustivelQueimado,
      kmPorLitro,
      lPor100Km,
      custoPorKm,
      consolidouRegistros,
      isMarcoInicial: false,
      combustivelConsumido,
      isMisturaCombustivel,
      trocaCombustivel,
      odoInconsistente,
    })
  }

  const mediaGeralKmPorL =
    consolidatedDistanceKm > 0 && consolidatedLiters > 0
      ? consolidatedDistanceKm / consolidatedLiters
      : null

  const custoMedioPorKm =
    consolidatedDistanceKm > 0 && consolidatedCost > 0
      ? consolidatedCost / consolidatedDistanceKm
      : null

  return {
    items,
    summary: {
      totalRegistros: sorted.length,
      ultimoOdoKm,
      primeiroOdoKm,
      distanciaTotalKm: consolidatedDistanceKm,
      totalLitros,
      totalGasto,
      mediaGeralKmPorL,
      custoMedioPorKm,
      ultimoConsumoKmPorL,
      pendentesFaltaPainel,
      temParcialPendente: pendingCount > 0,
    },
  }
}

export function findChronologicalOdoBounds(
  entries: FuelEntryRecord[],
  vehicleId: string,
  targetDateIso: string,
  excludeEntryId?: string | null,
): ChronologicalOdoBounds {
  const sorted = entries
    .filter((entry) => entry.veiculo_id === vehicleId && entry.id !== excludeEntryId)
    .slice()
    .sort(compareEntriesChronologically)

  const targetTime = new Date(targetDateIso).getTime()
  const before: FuelEntryRecord[] = []
  const after: FuelEntryRecord[] = []

  for (const entry of sorted) {
    const entryTime = new Date(entry.data_hora).getTime()
    if (!Number.isFinite(targetTime) || !Number.isFinite(entryTime) || entryTime <= targetTime) {
      before.push(entry)
    } else {
      after.push(entry)
    }
  }

  let prevOdoKm: number | null = null
  let anchorOdoKm: number | null = null
  let pendingLiters = 0
  let pendingCost = 0
  let pendingCount = 0

  for (const entry of before) {
    const odoKm = entry.odo_km !== null ? Number(entry.odo_km) : null
    if (odoKm !== null) {
      prevOdoKm = odoKm
    }

    const litros = entry.litros !== null ? Number(entry.litros) : null
    const valorPago = Number(entry.valor_pago) || 0

    if (litros === null) {
      if (odoKm !== null) {
        anchorOdoKm = odoKm
      }
      pendingLiters = 0
      pendingCost = 0
      pendingCount = 0
      continue
    }

    if (entry.falta_painel || odoKm === null || !entry.tanque_cheio || litros <= 0) {
      if (litros > 0) {
        pendingLiters += litros
      }
      pendingCost += valorPago
      pendingCount += 1
      continue
    }

    anchorOdoKm = odoKm
    pendingLiters = 0
    pendingCost = 0
    pendingCount = 0
  }

  let nextOdoKm: number | null = null
  let nextEntryLitros: number | null = null
  let nextEntryValorPago: number | null = null
  let nextEntryTanqueCheio = true
  let nextEntryFaltaPainel = false

  for (const entry of after) {
    if (entry.odo_km !== null) {
      nextOdoKm = Number(entry.odo_km)
      nextEntryLitros = entry.litros !== null ? Number(entry.litros) : null
      nextEntryValorPago = Number(entry.valor_pago) || null
      nextEntryTanqueCheio = entry.tanque_cheio
      nextEntryFaltaPainel = entry.falta_painel
      break
    }
  }

  return {
    prevOdoKm,
    nextOdoKm,
    anchorOdoKm,
    pendingLiters,
    pendingCost,
    pendingCount,
    nextEntryLitros,
    nextEntryValorPago,
    nextEntryTanqueCheio,
    nextEntryFaltaPainel,
  }
}

export function estimateFuelPreview(
  input: FuelValidationInput,
  bounds: ChronologicalOdoBounds,
): FuelPreviewEstimate {
  if (input.falta_painel || input.odo_km === null || !Number.isFinite(input.odo_km)) {
    return {
      distanciaKm: null,
      kmPorLitro: null,
      custoPorKm: null,
      consolidouRegistros: false,
      nextSegmentDistanceKm: null,
      nextSegmentKmPorLitro: null,
    }
  }

  let nextSegmentDistanceKm: number | null = null
  let nextSegmentKmPorLitro: number | null = null

  if (
    input.tanque_cheio &&
    bounds.nextOdoKm !== null &&
    bounds.nextEntryTanqueCheio &&
    !bounds.nextEntryFaltaPainel &&
    bounds.nextEntryLitros !== null &&
    bounds.nextEntryLitros > 0 &&
    bounds.nextOdoKm > input.odo_km
  ) {
    nextSegmentDistanceKm = bounds.nextOdoKm - input.odo_km
    nextSegmentKmPorLitro = nextSegmentDistanceKm / bounds.nextEntryLitros
  }

  if (!input.tanque_cheio) {
    const refOdo = bounds.prevOdoKm ?? bounds.anchorOdoKm
    const distanciaKm = refOdo !== null && input.odo_km > refOdo ? input.odo_km - refOdo : null
    return {
      distanciaKm,
      kmPorLitro: null,
      custoPorKm: null,
      consolidouRegistros: false,
      nextSegmentDistanceKm: null,
      nextSegmentKmPorLitro: null,
    }
  }

  if (bounds.anchorOdoKm === null || input.odo_km <= bounds.anchorOdoKm) {
    return {
      distanciaKm: null,
      kmPorLitro: null,
      custoPorKm: null,
      consolidouRegistros: false,
      nextSegmentDistanceKm,
      nextSegmentKmPorLitro,
    }
  }

  const distanciaKm = input.odo_km - bounds.anchorOdoKm
  if (input.litros === null || !Number.isFinite(input.litros) || input.litros <= 0) {
    return {
      distanciaKm,
      kmPorLitro: null,
      custoPorKm: null,
      consolidouRegistros: bounds.pendingCount > 0,
      nextSegmentDistanceKm,
      nextSegmentKmPorLitro,
    }
  }

  const totalLiters = bounds.pendingLiters + input.litros
  const totalCost = bounds.pendingCost + (input.valor_pago ?? 0)

  return {
    distanciaKm,
    kmPorLitro: totalLiters > 0 ? distanciaKm / totalLiters : null,
    custoPorKm: totalCost > 0 ? totalCost / distanciaKm : null,
    consolidouRegistros: bounds.pendingCount > 0,
    nextSegmentDistanceKm,
    nextSegmentKmPorLitro,
  }
}

export function extractRecentStations(
  entries: FuelEntryRecord[],
  vehicleId: string,
  limit = 4,
): string[] {
  const sortedDesc = entries
    .filter((entry) => entry.veiculo_id === vehicleId)
    .slice()
    .sort(compareEntriesChronologically)
    .reverse()

  const seen = new Set<string>()
  const stations: string[] = []

  for (const entry of sortedDesc) {
    const name = entry.posto_nome?.trim()
    if (!name) {
      continue
    }
    const key = name.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    stations.push(name)
    if (stations.length >= limit) {
      break
    }
  }

  return stations
}

export function findLastPriceForFuel(
  entries: FuelEntryRecord[],
  vehicleId: string,
  fuelType?: string | null,
): number | null {
  const sortedDesc = entries
    .filter((entry) => entry.veiculo_id === vehicleId && entry.preco_litro !== null && Number(entry.preco_litro) > 0)
    .slice()
    .sort(compareEntriesChronologically)
    .reverse()

  if (sortedDesc.length === 0) {
    return null
  }

  if (fuelType) {
    const exact = sortedDesc.find((entry) => entry.tipo_combustivel === fuelType)
    if (exact && exact.preco_litro !== null) {
      return Number(exact.preco_litro)
    }
  }

  const fallback = sortedDesc[0]
  return fallback && fallback.preco_litro !== null ? Number(fallback.preco_litro) : null
}

/**
 * Retorna o último tipo_combustivel válido registrado para o veículo.
 */
export function findLastFuelType(
  entries: FuelEntryRecord[],
  vehicleId: string,
): FuelType | null {
  const sortedDesc = entries
    .filter(
      (entry) =>
        entry.veiculo_id === vehicleId &&
        typeof entry.tipo_combustivel === 'string' &&
        FUEL_TYPE_OPTIONS.some((opt) => opt.value === entry.tipo_combustivel),
    )
    .slice()
    .sort(compareEntriesChronologically)
    .reverse()

  const latest = sortedDesc[0]
  return latest ? (latest.tipo_combustivel as FuelType) : null
}

export function validateFuelEntry(
  input: FuelValidationInput,
  activeVehicle: VehicleCapacityInfo,
  allVehicles: VehicleCapacityInfo[],
  lastValidOdoKm: number | null,
  context?: FuelValidationContext,
): FuelValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  let odoError: string | null = null
  let isLateEntryOdoHint = false
  let odoEqualWarning: string | null = null
  let unrealisticConsumptionWarning: string | null = null
  let pricePerLiterWarning: string | null = null
  let futureDateWarning: string | null = null
  let possibleDuplicateWarning: string | null = null

  let fuelIncompatible = false
  let fuelCompatibleVehicles: VehicleCapacityInfo[] = []
  if (input.tipo_combustivel && !isFuelAcceptedByVehicle(input.tipo_combustivel, activeVehicle)) {
    fuelIncompatible = true
    fuelCompatibleVehicles = allVehicles.filter(
      (v) => v.id !== activeVehicle.id && isFuelAcceptedByVehicle(input.tipo_combustivel, v),
    )
    const fuelLabel = getFuelTypeLabel(input.tipo_combustivel) ?? input.tipo_combustivel
    errors.push(`${activeVehicle.apelido} não aceita ${fuelLabel}. Troque o combustível ou selecione um veículo compatível.`)
  }

  if (input.litros === null || !Number.isFinite(input.litros) || input.litros <= 0) {
    errors.push('Informe a litragem abastecida (maior que zero).')
  }

  if (input.valor_pago === null || !Number.isFinite(input.valor_pago) || input.valor_pago <= 0) {
    errors.push('Informe o valor pago (maior que R$ 0,00).')
  }

  if (!input.falta_painel) {
    if (input.odo_km === null || !Number.isFinite(input.odo_km) || input.odo_km < 0) {
      odoError = 'Informe o odômetro (km) ou marque "Falta Painel".'
    } else if (lastValidOdoKm !== null && input.odo_km < lastValidOdoKm) {
      odoError = `O odômetro (${input.odo_km.toLocaleString('pt-BR')} km) não pode ser menor que o anterior (${lastValidOdoKm.toLocaleString('pt-BR')} km) para ${activeVehicle.apelido}.`
      isLateEntryOdoHint = true
    } else if (
      context?.nextOdoKm !== null &&
      context?.nextOdoKm !== undefined &&
      input.odo_km > context.nextOdoKm
    ) {
      odoError = `O odômetro (${input.odo_km.toLocaleString('pt-BR')} km) não pode ser maior que o registro posterior (${context.nextOdoKm.toLocaleString('pt-BR')} km).`
    } else if (lastValidOdoKm !== null && input.odo_km === lastValidOdoKm) {
      odoEqualWarning = 'Odômetro igual ao registro anterior (0 km rodados). Confira se não repetiu o valor.'
      warnings.push(odoEqualWarning)
    }

    if (odoError) {
      errors.push(odoError)
    }
  }

  let priceMismatch = false
  let expectedValorPago: number | null = null

  if (
    input.litros !== null &&
    input.litros > 0 &&
    input.preco_litro !== null &&
    input.preco_litro > 0
  ) {
    expectedValorPago = Number((input.litros * input.preco_litro).toFixed(2))
    if (
      input.valor_pago !== null &&
      Math.abs(input.valor_pago - input.litros * input.preco_litro) > 0.1 + 1e-6
    ) {
      priceMismatch = true
      warnings.push(
        `Divergência de valor: ${input.litros.toFixed(3).replace('.', ',')} L × R$ ${input.preco_litro.toFixed(3).replace('.', ',')} dá R$ ${expectedValorPago.toFixed(2).replace('.', ',')}.`,
      )
    }
  }

  if (input.preco_litro !== null && input.preco_litro > 0) {
    if (input.preco_litro < 2.5 || input.preco_litro > 15) {
      pricePerLiterWarning = `Preço/L fora da faixa usual (R$ ${input.preco_litro.toFixed(3).replace('.', ',')}). Confira a vírgula.`
      warnings.push(pricePerLiterWarning)
    } else if (context?.lastPriceForFuel && context.lastPriceForFuel > 0) {
      const ratio = Math.abs(input.preco_litro - context.lastPriceForFuel) / context.lastPriceForFuel
      if (ratio > 0.25) {
        pricePerLiterWarning = `Preço/L variou mais de 25% em relação ao último registrado (R$ ${context.lastPriceForFuel.toFixed(3).replace('.', ',')}).`
        warnings.push(pricePerLiterWarning)
      }
    }
  }

  const minKmPerL = activeVehicle.tipo === 'carro' ? 3 : 4
  const maxKmPerL = activeVehicle.tipo === 'carro' ? 30 : 45
  const cycleMultiplier = Math.max(1, (context?.pendingCount ?? 0) + 1)
  const maxReasonableDistanceKm = Math.min(
    2500,
    Math.max(400, Math.round(activeVehicle.capacidade_tanque_litros * maxKmPerL * cycleMultiplier)),
  )

  if (
    context?.previewDistanceKm !== null &&
    context?.previewDistanceKm !== undefined &&
    context.previewDistanceKm > maxReasonableDistanceKm
  ) {
    unrealisticConsumptionWarning = `Salto de ${context.previewDistanceKm.toLocaleString('pt-BR')} km supera a autonomia estimada de ${activeVehicle.apelido} (máx. ~${maxReasonableDistanceKm.toLocaleString('pt-BR')} km). Verifique o odômetro.`
    warnings.push(unrealisticConsumptionWarning)
  } else if (
    context?.previewKmPorLitro !== null &&
    context?.previewKmPorLitro !== undefined &&
    (context.previewKmPorLitro < minKmPerL || context.previewKmPorLitro > maxKmPerL)
  ) {
    unrealisticConsumptionWarning = `Consumo previsto de ${context.previewKmPorLitro.toFixed(2).replace('.', ',')} km/L está fora da curva para ${activeVehicle.apelido}. Confira odômetro e litros.`
    warnings.push(unrealisticConsumptionWarning)
  } else if (
    context?.previewNextKmPorLitro !== null &&
    context?.previewNextKmPorLitro !== undefined &&
    (context.previewNextKmPorLitro < minKmPerL || context.previewNextKmPorLitro > maxKmPerL)
  ) {
    unrealisticConsumptionWarning = `No lançamento tardio, o trecho seguinte ficaria com ${context.previewNextKmPorLitro.toFixed(2).replace('.', ',')} km/L (+${(context.previewNextDistanceKm ?? 0).toLocaleString('pt-BR')} km), fora da curva de ${activeVehicle.apelido}.`
    warnings.push(unrealisticConsumptionWarning)
  }

  if (context?.targetDateIso) {
    const targetMs = new Date(context.targetDateIso).getTime()
    const nowMs = (context.now ?? new Date()).getTime()
    if (Number.isFinite(targetMs) && targetMs > nowMs + 10 * 60 * 1000) {
      futureDateWarning = 'Data/hora está no futuro. Confira o relógio para não inverter a ordem do histórico.'
      warnings.push(futureDateWarning)
    }

    if (context.existingEntries && context.existingEntries.length > 0 && Number.isFinite(targetMs)) {
      const fifteenMinutesMs = 15 * 60 * 1000
      const duplicate = context.existingEntries.find((entry) => {
        if (entry.veiculo_id !== activeVehicle.id || entry.id === context.excludeEntryId) {
          return false
        }
        const entryMs = new Date(entry.data_hora).getTime()
        if (!Number.isFinite(entryMs) || Math.abs(entryMs - targetMs) > fifteenMinutesMs) {
          return false
        }
        const sameValue =
          input.valor_pago !== null && Math.abs(Number(entry.valor_pago) - input.valor_pago) <= 0.05
        const sameOdo =
          !input.falta_painel &&
          input.odo_km !== null &&
          entry.odo_km !== null &&
          Number(entry.odo_km) === input.odo_km
        return sameValue || sameOdo
      })

      if (duplicate) {
        possibleDuplicateWarning = 'Já existe um lançamento muito próximo com mesmo valor ou odômetro. Verifique para evitar duplicidade.'
        warnings.push(possibleDuplicateWarning)
      }
    }
  }

  const maxTankLiters = Number((activeVehicle.capacidade_tanque_litros * 1.05).toFixed(2))
  let tankIncompatible = false
  let compatibleVehicles: VehicleCapacityInfo[] = []

  if (input.litros !== null && input.litros > maxTankLiters) {
    tankIncompatible = true
    compatibleVehicles = allVehicles.filter(
      (vehicle) =>
        vehicle.id !== activeVehicle.id &&
        input.litros !== null &&
        input.litros <= vehicle.capacidade_tanque_litros * 1.05,
    )
    warnings.push(
      `A litragem (${input.litros.toFixed(2).replace('.', ',')} L) excede a capacidade de ${activeVehicle.apelido} (${activeVehicle.capacidade_tanque_litros.toFixed(1).replace('.', ',')} L).`,
    )
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    odoError,
    isLateEntryOdoHint,
    odoEqualWarning,
    unrealisticConsumptionWarning,
    pricePerLiterWarning,
    futureDateWarning,
    possibleDuplicateWarning,
    priceMismatch,
    expectedValorPago,
    tankIncompatible,
    maxTankLiters,
    compatibleVehicles,
    fuelIncompatible,
    fuelCompatibleVehicles,
    maxReasonableDistanceKm,
  }
}

export type PanelFuelGaugeLevel = 'cheio' | 'incompleto' | null

export interface TankFillSuggestionInput {
  litros: number | null
  valorPago: number | null
  capacidadeTanqueLitros: number
  distanciaKm: number | null
  mediaHistoricaKmPorL: number | null
  pendingLiters?: number
  panelGaugeLevel: PanelFuelGaugeLevel
  panelCapturedAfterPump: boolean | null
}

export interface TankFillSuggestion {
  suggestedTanqueCheio: boolean
  confidence: 'alta' | 'media'
  reason: string
  expectedLiters: number | null
}

function isRoundCurrencyAmount(val: number | null | undefined): boolean {
  if (val === null || val === undefined || !Number.isFinite(val) || val < 20) {
    return false
  }
  return Math.abs(val - Math.round(val / 10) * 10) < 0.01
}

/**
 * Sugere (sem sobrescrever automaticamente) se o abastecimento parece Tanque Cheio ou Parcial
 * combinando distância rodada ÷ média histórica, pista de valor redondo e marcador do painel
 * conferido pela ordem EXIF das fotos.
 */
export function suggestTankFillStatus(
  input: TankFillSuggestionInput,
): TankFillSuggestion | null {
  const hasDistanceAndAvg =
    input.distanciaKm !== null &&
    Number.isFinite(input.distanciaKm) &&
    input.distanciaKm > 0 &&
    input.mediaHistoricaKmPorL !== null &&
    Number.isFinite(input.mediaHistoricaKmPorL) &&
    input.mediaHistoricaKmPorL > 0

  const expectedLiters = hasDistanceAndAvg
    ? Number(((input.distanciaKm as number) / (input.mediaHistoricaKmPorL as number)).toFixed(2))
    : null

  const roundValue = isRoundCurrencyAmount(input.valorPago)
  const panelIncompletoPosBomba =
    input.panelGaugeLevel === 'incompleto' && input.panelCapturedAfterPump === true

  // Regra 1: Matemática local (funciona online e offline)
  if (
    expectedLiters !== null &&
    expectedLiters >= 4 &&
    input.litros !== null &&
    Number.isFinite(input.litros) &&
    input.litros > 0
  ) {
    const totalCycleLiters = input.litros + (input.pendingLiters ?? 0)
    const ratio = totalCycleLiters / expectedLiters

    if (ratio <= 0.62 && (roundValue || panelIncompletoPosBomba)) {
      const motivoExtra = roundValue
        ? `valor redondo R$ ${(input.valorPago ?? 0).toFixed(2).replace('.', ',')}`
        : 'marcador do painel incompleto'
      return {
        suggestedTanqueCheio: false,
        confidence: 'alta',
        expectedLiters,
        reason: `Para +${Math.round(input.distanciaKm!)} km rodados, o esperado seria ~${expectedLiters.toFixed(1).replace('.', ',')} L (foram ${totalCycleLiters.toFixed(1).replace('.', ',')} L, ${motivoExtra}).`,
      }
    }

    if (ratio <= 0.55 && input.litros < input.capacidadeTanqueLitros * 0.7) {
      return {
        suggestedTanqueCheio: false,
        confidence: 'media',
        expectedLiters,
        reason: `Para +${Math.round(input.distanciaKm!)} km rodados, o esperado seria ~${expectedLiters.toFixed(1).replace('.', ',')} L (foram ${totalCycleLiters.toFixed(1).replace('.', ',')} L).`,
      }
    }
  }

  // Regra 2: Painel fotografado DEPOIS da bomba indicando tanque incompleto
  if (
    panelIncompletoPosBomba &&
    (input.litros === null || input.litros < input.capacidadeTanqueLitros * 0.75)
  ) {
    return {
      suggestedTanqueCheio: false,
      confidence: 'alta',
      expectedLiters,
      reason: 'A foto do painel tirada após a bomba indica tanque incompleto.',
    }
  }

  // Regra 3: Painel cheio (exceto se comprovadamente fotografado antes da bomba)
  if (input.panelGaugeLevel === 'cheio' && input.panelCapturedAfterPump !== false) {
    return {
      suggestedTanqueCheio: true,
      confidence: 'media',
      expectedLiters,
      reason: 'O marcador de combustível na foto do painel aparece 100% cheio.',
    }
  }

  return null
}

