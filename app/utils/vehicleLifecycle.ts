import type { Tables } from '~/types/database.types'
import {
  addMonthsToIsoDate,
  diffDaysIso,
  type EvaluatedMaintenancePlan,
  type MaintenanceAlertStatus,
  type MaintenanceVehicleContext,
} from './maintenanceCalculations'
import type { EvaluatedVehicleRoutine } from './routineAlerts'

export type VehicleComponentType = 'pneu' | 'bateria' | 'transmissao' | 'pastilha_freio'
export type VehicleComponentPosition = 'dianteiro' | 'traseiro' | 'jogo_completo' | 'unico'
export type VehicleDocumentType =
  | 'seguro'
  | 'licenciamento'
  | 'ipva'
  | 'garantia_fabrica'
  | 'cnh'
  | 'outro'

export type VehicleComponentRecord = Tables<'componentes_veiculo'>
export type VehicleDocumentRecord = Tables<'documentos_veiculo'>

export interface TireUsagePreset {
  id: string
  label: string
  vehicleType: 'moto' | 'carro' | 'ambos'
  vidaUtilKm: number
  vidaUtilMeses: number
  severoReduzMetade: boolean
  hint: string
}

export interface EvaluatedVehicleComponent {
  component: VehicleComponentRecord
  status: MaintenanceAlertStatus
  statusLabel: string
  reason: string
  kmRodados: number | null
  effectiveVidaUtilKm: number | null
  effectiveVidaUtilMeses: number | null
  kmRestantes: number | null
  percentualRestante: number | null
  dataBaseValidadeIso: string
  dataValidadeIso: string | null
  diasRestantes: number | null
  dotFabricacaoIso: string | null
  garantiaAteIso: string | null
  emGarantia: boolean
  reducaoSeveraAtiva: boolean
  custoPorKmAtual: number | null
  latestBatteryVolts: number | null
}

export interface RetiredComponentStats {
  kmDuracao: number | null
  diasDuracao: number | null
  mesesDuracao: number | null
  custoPorKm: number | null
}

export interface EvaluatedVehicleDocument {
  document: VehicleDocumentRecord
  status: MaintenanceAlertStatus
  statusLabel: string
  reason: string
  diasRestantes: number | null
}

export type UnifiedAlertSource = 'rotina' | 'plano' | 'pneu' | 'peca' | 'documento'

export interface UnifiedGarageAlert {
  id: string
  source: UnifiedAlertSource
  sourceLabel: string
  title: string
  subtitle: string
  status: MaintenanceAlertStatus
  statusLabel: string
  reason: string
  urgencyScore: number
}

export const COMPONENT_TYPE_OPTIONS: ReadonlyArray<{
  value: VehicleComponentType
  label: string
}> = [
  { value: 'pneu', label: 'Pneu' },
  { value: 'bateria', label: 'Bateria' },
  { value: 'transmissao', label: 'Kit Relação / Correia' },
  { value: 'pastilha_freio', label: 'Pastilha de Freio' },
]

export const COMPONENT_POSITION_OPTIONS: ReadonlyArray<{
  value: VehicleComponentPosition
  label: string
}> = [
  { value: 'dianteiro', label: 'Dianteiro' },
  { value: 'traseiro', label: 'Traseiro' },
  { value: 'jogo_completo', label: 'Jogo completo / Par' },
  { value: 'unico', label: 'Único' },
]

export const DOCUMENT_TYPE_OPTIONS: ReadonlyArray<{
  value: VehicleDocumentType
  label: string
}> = [
  { value: 'seguro', label: 'Seguro / Assistência 24h' },
  { value: 'licenciamento', label: 'Licenciamento (CRLV-e)' },
  { value: 'ipva', label: 'IPVA' },
  { value: 'garantia_fabrica', label: 'Garantia de Fábrica' },
  { value: 'cnh', label: 'CNH do Condutor' },
  { value: 'outro', label: 'Outro documento' },
]

export const TIRE_USAGE_PRESETS: ReadonlyArray<TireUsagePreset> = [
  {
    id: 'moto_bigtrail_80_20',
    label: 'Moto Big Trail 80/20',
    vehicleType: 'moto',
    vidaUtilKm: 12000,
    vidaUtilMeses: 60,
    severoReduzMetade: true,
    hint: '12.000 km · validade 5 anos',
  },
  {
    id: 'moto_touring',
    label: 'Moto Touring / Asfalto',
    vehicleType: 'moto',
    vidaUtilKm: 15000,
    vidaUtilMeses: 60,
    severoReduzMetade: false,
    hint: '15.000 km · validade 5 anos',
  },
  {
    id: 'moto_offroad',
    label: 'Moto Cravo / Off-road',
    vehicleType: 'moto',
    vidaUtilKm: 6000,
    vidaUtilMeses: 60,
    severoReduzMetade: true,
    hint: '6.000 km · validade 5 anos',
  },
  {
    id: 'carro_passeio',
    label: 'Carro Passeio / SUV',
    vehicleType: 'carro',
    vidaUtilKm: 45000,
    vidaUtilMeses: 60,
    severoReduzMetade: false,
    hint: '45.000 km · validade 5 anos',
  },
]

export function getComponentTypeLabel(tipo: string): string {
  return COMPONENT_TYPE_OPTIONS.find((opt) => opt.value === tipo)?.label ?? 'Componente'
}

export function getComponentPositionLabel(posicao: string): string {
  return COMPONENT_POSITION_OPTIONS.find((opt) => opt.value === posicao)?.label ?? 'Único'
}

export function getDocumentTypeLabel(tipo: string): string {
  return DOCUMENT_TYPE_OPTIONS.find((opt) => opt.value === tipo)?.label ?? 'Documento'
}

function todayUtcIso(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseTireDotToIsoDate(dot: string | null | undefined): string | null {
  if (!dot || typeof dot !== 'string') {
    return null
  }
  const digits = dot.replace(/\D/g, '')
  if (digits.length !== 4) {
    return null
  }
  const week = Number.parseInt(digits.slice(0, 2), 10)
  const yearShort = Number.parseInt(digits.slice(2, 4), 10)
  if (!Number.isFinite(week) || !Number.isFinite(yearShort) || week < 1 || week > 53) {
    return null
  }
  const fullYear = yearShort >= 80 ? 1900 + yearShort : 2000 + yearShort
  const janFirstMs = Date.UTC(fullYear, 0, 1)
  const target = new Date(janFirstMs + (week - 1) * 7 * 86_400_000)
  const y = target.getUTCFullYear()
  const m = String(target.getUTCMonth() + 1).padStart(2, '0')
  const d = String(target.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function evaluateVehicleComponent(
  comp: VehicleComponentRecord,
  vehicle: Pick<MaintenanceVehicleContext, 'modo_uso_severo'>,
  currentOdoKm: number | null,
  options?: {
    todayIso?: string
    latestBatteryVolts?: number | null
  },
): EvaluatedVehicleComponent {
  const today = (options?.todayIso ?? todayUtcIso()).slice(0, 10)
  const kmRodados =
    currentOdoKm !== null && Number.isFinite(currentOdoKm)
      ? Math.max(0, Math.round(currentOdoKm) - comp.odo_instalacao)
      : null

  const reducaoSeveraAtiva = Boolean(vehicle.modo_uso_severo && comp.severo_reduz_metade)
  const effectiveVidaUtilKm =
    comp.vida_util_km && comp.vida_util_km > 0
      ? reducaoSeveraAtiva
        ? Math.max(500, Math.round(comp.vida_util_km / 2))
        : comp.vida_util_km
      : null

  const effectiveVidaUtilMeses =
    comp.vida_util_meses && comp.vida_util_meses > 0
      ? reducaoSeveraAtiva && comp.tipo_componente !== 'pneu'
        ? Math.max(1, Math.round(comp.vida_util_meses / 2))
        : comp.vida_util_meses
      : null

  const kmRestantes =
    effectiveVidaUtilKm !== null && kmRodados !== null ? effectiveVidaUtilKm - kmRodados : null

  const percentualRestante =
    effectiveVidaUtilKm !== null && effectiveVidaUtilKm > 0 && kmRodados !== null
      ? Math.max(
          0,
          Math.min(100, Math.round(((effectiveVidaUtilKm - kmRodados) / effectiveVidaUtilKm) * 100)),
        )
      : null

  const dotFabricacaoIso =
    comp.tipo_componente === 'pneu' ? parseTireDotToIsoDate(comp.dot_codigo) : null
  const dataBaseValidadeIso =
    dotFabricacaoIso && dotFabricacaoIso < comp.data_instalacao
      ? dotFabricacaoIso
      : comp.data_instalacao

  const dataValidadeIso =
    effectiveVidaUtilMeses !== null
      ? addMonthsToIsoDate(dataBaseValidadeIso, effectiveVidaUtilMeses)
      : null
  const diasRestantes = dataValidadeIso ? diffDaysIso(today, dataValidadeIso) : null

  const garantiaAteIso =
    comp.garantia_meses && comp.garantia_meses > 0
      ? addMonthsToIsoDate(comp.data_instalacao, comp.garantia_meses)
      : null
  const emGarantia = Boolean(garantiaAteIso && today <= garantiaAteIso)

  const latestBatteryVolts =
    comp.tipo_componente === 'bateria' &&
    options?.latestBatteryVolts !== undefined &&
    options?.latestBatteryVolts !== null &&
    Number.isFinite(options.latestBatteryVolts)
      ? options.latestBatteryVolts
      : null

  const valorPago = Number(comp.valor_pago) || 0
  const custoPorKmAtual =
    kmRodados !== null && kmRodados > 0 && valorPago > 0 ? valorPago / kmRodados : null

  const sulcoMm =
    comp.tipo_componente === 'pneu' &&
    comp.sulco_atual_mm !== null &&
    Number.isFinite(Number(comp.sulco_atual_mm))
      ? Number(comp.sulco_atual_mm)
      : null

  const twiVencido = sulcoMm !== null && sulcoMm <= 1.6
  const twiAtencao = sulcoMm !== null && sulcoMm > 1.6 && sulcoMm < 2.0
  const kmVencido = kmRestantes !== null && kmRestantes <= 0
  const dateVencido = diasRestantes !== null && diasRestantes < 0
  const kmAtencao =
    kmRestantes !== null &&
    ((percentualRestante !== null && percentualRestante <= 15) || kmRestantes <= 1000)
  const dateAtencao = diasRestantes !== null && diasRestantes <= 30
  const batteryLowVoltage = latestBatteryVolts !== null && latestBatteryVolts < 12.0

  let status: MaintenanceAlertStatus = 'em_dia'
  let statusLabel = 'Em dia'
  let reason = 'Dentro da vida útil recomendada.'

  if (
    effectiveVidaUtilKm === null &&
    effectiveVidaUtilMeses === null &&
    sulcoMm === null &&
    !batteryLowVoltage
  ) {
    status = 'sem_base'
    statusLabel = 'Sem base'
    reason = 'Defina vida útil em km ou meses para monitorar trocas.'
  } else if (twiVencido || kmVencido || dateVencido) {
    status = 'vencido'
    statusLabel = 'Trocar'
    if (twiVencido && sulcoMm !== null) {
      reason = `Sulco de ${sulcoMm.toFixed(1).replace('.', ',')} mm atingiu o limite TWI (≤ 1,6 mm).`
    } else if (kmVencido && kmRestantes !== null) {
      reason = `Atingiu a vida útil recomendada (${Math.abs(kmRestantes).toLocaleString('pt-BR')} km além).`
    } else {
      reason = `Validade recomendada atingida (${dataValidadeIso ?? ''}).`
    }
  } else if (twiAtencao || kmAtencao || dateAtencao || batteryLowVoltage) {
    status = 'atencao'
    statusLabel = 'Atenção'
    if (twiAtencao && sulcoMm !== null) {
      reason = `Sulco em ${sulcoMm.toFixed(1).replace('.', ',')} mm — próximo ao limite TWI (1,6 mm).`
    } else if (batteryLowVoltage && latestBatteryVolts !== null) {
      reason = `Tensão baixa lida no painel (${latestBatteryVolts.toFixed(1).replace('.', ',')}V). Verifique carga.`
    } else if (kmAtencao && kmRestantes !== null) {
      reason = `Restam ~${kmRestantes.toLocaleString('pt-BR')} km da vida útil recomendada.`
    } else if (diasRestantes !== null) {
      reason = `Faltam ${diasRestantes} dia(s) para a validade recomendada.`
    }
  } else if (kmRestantes !== null) {
    reason = `Restam ~${kmRestantes.toLocaleString('pt-BR')} km (${percentualRestante ?? 0}% útil).`
  } else if (diasRestantes !== null) {
    reason = `Validade recomendada em ${diasRestantes} dia(s).`
  }

  return {
    component: comp,
    status,
    statusLabel,
    reason,
    kmRodados,
    effectiveVidaUtilKm,
    effectiveVidaUtilMeses,
    kmRestantes,
    percentualRestante,
    dataBaseValidadeIso,
    dataValidadeIso,
    diasRestantes,
    dotFabricacaoIso,
    garantiaAteIso,
    emGarantia,
    reducaoSeveraAtiva,
    custoPorKmAtual,
    latestBatteryVolts,
  }
}

export function computeRetiredComponentStats(
  comp: VehicleComponentRecord,
): RetiredComponentStats {
  const kmDuracao =
    comp.odo_remocao !== null && Number.isFinite(comp.odo_remocao)
      ? Math.max(0, comp.odo_remocao - comp.odo_instalacao)
      : null
  const diasDuracao = comp.data_remocao
    ? diffDaysIso(comp.data_instalacao, comp.data_remocao)
    : null
  const mesesDuracao =
    diasDuracao !== null && diasDuracao >= 0
      ? Number((diasDuracao / 30.4375).toFixed(1))
      : null
  const valor = Number(comp.valor_pago) || 0
  const custoPorKm = kmDuracao !== null && kmDuracao > 0 && valor > 0 ? valor / kmDuracao : null

  return {
    kmDuracao,
    diasDuracao,
    mesesDuracao,
    custoPorKm,
  }
}

export function evaluateVehicleDocument(
  doc: VehicleDocumentRecord,
  todayIso?: string,
): EvaluatedVehicleDocument {
  const today = (todayIso ?? todayUtcIso()).slice(0, 10)
  const diasRestantes = doc.data_vencimento ? diffDaysIso(today, doc.data_vencimento) : null

  if (diasRestantes === null) {
    return {
      document: doc,
      status: 'sem_base',
      statusLabel: 'Sem vencimento',
      reason: 'Documento ativo sem data de vencimento cadastrada.',
      diasRestantes: null,
    }
  }

  if (diasRestantes < 0) {
    return {
      document: doc,
      status: 'vencido',
      statusLabel: 'Vencido',
      reason: `Venceu há ${Math.abs(diasRestantes)} dia(s).`,
      diasRestantes,
    }
  }

  if (diasRestantes <= 30) {
    return {
      document: doc,
      status: 'atencao',
      statusLabel: 'Vence em breve',
      reason:
        diasRestantes === 0
          ? 'Vence hoje!'
          : `Vence em ${diasRestantes} dia(s).`,
      diasRestantes,
    }
  }

  return {
    document: doc,
    status: 'em_dia',
    statusLabel: 'Vigente',
    reason: `Válido por mais ${diasRestantes} dia(s).`,
    diasRestantes,
  }
}

const ALERT_PRIO: Record<MaintenanceAlertStatus, number> = {
  vencido: 0,
  atencao: 1,
  em_dia: 2,
  sem_base: 3,
}

export function buildUnifiedGarageAlerts(
  evaluatedPlans: readonly EvaluatedMaintenancePlan[],
  evaluatedComponents: readonly EvaluatedVehicleComponent[],
  evaluatedDocuments: readonly EvaluatedVehicleDocument[],
  evaluatedRoutines: readonly EvaluatedVehicleRoutine[] = [],
): UnifiedGarageAlert[] {
  const alerts: UnifiedGarageAlert[] = []

  for (const item of evaluatedRoutines) {
    alerts.push({
      id: `routine:${item.routine.id}`,
      source: 'rotina',
      sourceLabel: 'Rotina',
      title: item.routine.titulo,
      subtitle: `A cada ${item.routine.intervalo_dias} dia(s)`,
      status: item.status,
      statusLabel: item.statusLabel,
      reason: item.reason,
      urgencyScore: item.diasRestantes ?? 99999,
    })
  }

  for (const item of evaluatedPlans) {
    alerts.push({
      id: `plan:${item.plan.id}`,
      source: 'plano',
      sourceLabel: item.plan.tipo_regra === 'marco_fixo' ? 'Garantia' : 'Plano',
      title: item.plan.nome,
      subtitle:
        item.nextMarcoKm !== null
          ? `Alvo ${item.nextMarcoKm.toLocaleString('pt-BR')} km`
          : 'Regra de prazo',
      status: item.status,
      statusLabel: item.statusLabel,
      reason: item.reason,
      urgencyScore: item.kmRestantes ?? item.diasRestantes ?? 99999,
    })
  }

  for (const item of evaluatedComponents) {
    const isTire = item.component.tipo_componente === 'pneu'
    const pos =
      item.component.posicao !== 'unico'
        ? ` · ${getComponentPositionLabel(item.component.posicao)}`
        : ''
    alerts.push({
      id: `comp:${item.component.id}`,
      source: isTire ? 'pneu' : 'peca',
      sourceLabel: isTire ? 'Pneu' : getComponentTypeLabel(item.component.tipo_componente),
      title: `${item.component.marca}${item.component.modelo ? ` ${item.component.modelo}` : ''}${pos}`,
      subtitle: `${getComponentTypeLabel(item.component.tipo_componente)}${pos}`,
      status: item.status,
      statusLabel: item.statusLabel,
      reason: item.reason,
      urgencyScore: item.kmRestantes ?? item.diasRestantes ?? 99999,
    })
  }

  for (const item of evaluatedDocuments) {
    alerts.push({
      id: `doc:${item.document.id}`,
      source: 'documento',
      sourceLabel: getDocumentTypeLabel(item.document.tipo),
      title: item.document.titulo,
      subtitle: item.document.entidade || getDocumentTypeLabel(item.document.tipo),
      status: item.status,
      statusLabel: item.statusLabel,
      reason: item.reason,
      urgencyScore: item.diasRestantes ?? 99999,
    })
  }

  return alerts.sort((a, b) => {
    const prioDiff = ALERT_PRIO[a.status] - ALERT_PRIO[b.status]
    if (prioDiff !== 0) {
      return prioDiff
    }
    return a.urgencyScore - b.urgencyScore
  })
}

