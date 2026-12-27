import type { Tables } from '~/types/database.types'

export type MaintenanceRuleType = 'marco_fixo' | 'odometro_real'
export type MaintenanceEntryType = 'revisao_garantia' | 'preventiva' | 'corretiva' | 'melhoria'
export type MaintenanceCategory =
  | 'revisao'
  | 'motor'
  | 'transmissao'
  | 'freios'
  | 'pneus'
  | 'eletrica'
  | 'suspensao'
  | 'fluidos'
  | 'outros'
export type MaintenanceAlertStatus = 'vencido' | 'atencao' | 'em_dia' | 'sem_base'

export type MaintenancePlanRecord = Tables<'planos_manutencao'>
export type MaintenanceRecord = Tables<'manutencoes'>
export type MaintenanceVehicleContext = Pick<
  Tables<'veiculos'>,
  'tipo' | 'marca' | 'modelo' | 'apelido' | 'data_entrega' | 'data_emissao_nf' | 'modo_uso_severo'
>

export interface DefaultMaintenancePlanPreset {
  nome: string
  categoria: MaintenanceCategory
  tipo_regra: MaintenanceRuleType
  primeiro_marco_km: number | null
  intervalo_km: number | null
  tolerancia_primeiro_km: number
  tolerancia_km: number
  primeiro_prazo_meses: number | null
  tolerancia_primeiro_dias: number
  intervalo_meses: number | null
  tolerancia_dias: number
  severo_reduz_metade: boolean
  especificacao: string | null
  ordem: number
}

export interface EvaluatedMaintenancePlan {
  plan: MaintenancePlanRecord
  status: MaintenanceAlertStatus
  statusLabel: string
  reason: string
  lastExecution: MaintenanceRecord | null
  nextMarcoKm: number | null
  janelaKmMin: number | null
  janelaKmMax: number | null
  kmRestantes: number | null
  proximaDataIso: string | null
  janelaDataMinIso: string | null
  janelaDataMaxIso: string | null
  diasRestantes: number | null
  effectiveIntervalKm: number | null
  effectiveIntervalMonths: number | null
  reducaoSeveraAtiva: boolean
}

export interface MaintenanceSummary {
  totalRegistros: number
  totalGasto: number
  custoPorKm: number | null
  odoAtualKm: number | null
  vencidos: number
  atencao: number
  emDia: number
  semBase: number
  totalAlertasAtivos: number
  proximoAlerta: EvaluatedMaintenancePlan | null
}

export const MAINTENANCE_TYPE_OPTIONS: ReadonlyArray<{ value: MaintenanceEntryType; label: string }> = [
  { value: 'revisao_garantia', label: 'Revisão de garantia' },
  { value: 'preventiva', label: 'Preventiva / Troca' },
  { value: 'corretiva', label: 'Corretiva / Reparo' },
  { value: 'melhoria', label: 'Acessório / Melhoria' },
]

export const MAINTENANCE_CATEGORY_OPTIONS: ReadonlyArray<{
  value: MaintenanceCategory
  label: string
}> = [
  { value: 'revisao', label: 'Revisão periódica' },
  { value: 'motor', label: 'Motor / Óleo / Velas' },
  { value: 'transmissao', label: 'Corrente / Transmissão' },
  { value: 'freios', label: 'Freios / Pastilhas' },
  { value: 'fluidos', label: 'Fluidos / Arrefecimento' },
  { value: 'pneus', label: 'Pneus / Rodas' },
  { value: 'suspensao', label: 'Suspensão / Direção' },
  { value: 'eletrica', label: 'Bateria / Elétrica' },
  { value: 'outros', label: 'Outros' },
]

export function getMaintenanceTypeLabel(tipo: string): string {
  return MAINTENANCE_TYPE_OPTIONS.find((opt) => opt.value === tipo)?.label ?? 'Preventiva'
}

export function getMaintenanceCategoryLabel(categoria: string): string {
  return MAINTENANCE_CATEGORY_OPTIONS.find((opt) => opt.value === categoria)?.label ?? 'Outros'
}

export function computeCurrentVehicleOdometer(
  fuelOdos: ReadonlyArray<number | null | undefined>,
  maintOdos: ReadonlyArray<number | null | undefined>,
): number | null {
  let maxOdo: number | null = null
  for (const val of [...fuelOdos, ...maintOdos]) {
    if (val === null || val === undefined) {
      continue
    }
    const num = Number(val)
    if (!Number.isFinite(num) || num < 0) {
      continue
    }
    const rounded = Math.round(num)
    if (maxOdo === null || rounded > maxOdo) {
      maxOdo = rounded
    }
  }
  return maxOdo
}

function parseIsoDateParts(isoDate: string | null | undefined): {
  year: number
  month: number
  day: number
} | null {
  if (!isoDate || typeof isoDate !== 'string') {
    return null
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim())
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }
  return { year, month, day }
}

function formatUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addMonthsToIsoDate(isoDate: string | null | undefined, months: number): string | null {
  const parts = parseIsoDateParts(isoDate)
  if (!parts || !Number.isFinite(months)) {
    return null
  }
  const totalMonths = parts.year * 12 + (parts.month - 1) + Math.round(months)
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = Math.min(parts.day, daysInTargetMonth)
  return formatUtcIsoDate(new Date(Date.UTC(targetYear, targetMonth, clampedDay)))
}

export function addDaysToIsoDate(isoDate: string | null | undefined, days: number): string | null {
  const parts = parseIsoDateParts(isoDate)
  if (!parts || !Number.isFinite(days)) {
    return null
  }
  const ms = Date.UTC(parts.year, parts.month - 1, parts.day) + Math.round(days) * 86_400_000
  return formatUtcIsoDate(new Date(ms))
}

export function diffDaysIso(
  fromIso: string | null | undefined,
  toIso: string | null | undefined,
): number | null {
  const a = parseIsoDateParts(fromIso)
  const b = parseIsoDateParts(toIso)
  if (!a || !b) {
    return null
  }
  const aMs = Date.UTC(a.year, a.month - 1, a.day)
  const bMs = Date.UTC(b.year, b.month - 1, b.day)
  return Math.round((bMs - aMs) / 86_400_000)
}

function getLatestPlanExecution(
  plan: MaintenancePlanRecord,
  maintenances: readonly MaintenanceRecord[],
): MaintenanceRecord | null {
  let matching = maintenances.filter((m) => m.plano_id === plan.id)
  if (matching.length === 0 && plan.tipo_regra === 'marco_fixo') {
    matching = maintenances.filter((m) => m.tipo === 'revisao_garantia')
  }
  if (matching.length === 0) {
    return null
  }
  const sorted = matching.slice().sort((a, b) => {
    const odoDiff = b.odo_km - a.odo_km
    if (odoDiff !== 0) {
      return odoDiff
    }
    const dateDiff = b.data_realizacao.localeCompare(a.data_realizacao)
    if (dateDiff !== 0) {
      return dateDiff
    }
    return b.created_at.localeCompare(a.created_at)
  })
  return sorted[0] ?? null
}

function resolveLastCompletedMarco(
  lastExecution: MaintenanceRecord,
  plan: MaintenancePlanRecord,
  stepKm: number,
): number {
  if (lastExecution.marco_km !== null && lastExecution.marco_km !== undefined) {
    return lastExecution.marco_km
  }
  if (
    plan.primeiro_marco_km &&
    lastExecution.odo_km <= plan.primeiro_marco_km + (plan.tolerancia_primeiro_km ?? 100)
  ) {
    return plan.primeiro_marco_km
  }
  const tolKm = plan.tolerancia_km ?? 500
  const nearestStep = Math.round(lastExecution.odo_km / stepKm) * stepKm
  if (nearestStep >= stepKm && Math.abs(lastExecution.odo_km - nearestStep) <= tolKm) {
    return nearestStep
  }
  return lastExecution.odo_km
}

export function evaluateMaintenancePlan(
  plan: MaintenancePlanRecord,
  vehicle: MaintenanceVehicleContext,
  maintenances: readonly MaintenanceRecord[],
  currentOdoKm: number | null,
  todayIso?: string,
): EvaluatedMaintenancePlan {
  const today = (todayIso ?? formatUtcIsoDate(new Date())).slice(0, 10)
  const lastExecution = getLatestPlanExecution(plan, maintenances)
  const deliveryBaseDate = vehicle.data_entrega || vehicle.data_emissao_nf || null

  let nextMarcoKm: number | null = null
  let janelaKmMin: number | null = null
  let janelaKmMax: number | null = null
  let proximaDataIso: string | null = null
  let janelaDataMinIso: string | null = null
  let janelaDataMaxIso: string | null = null
  let effectiveIntervalKm: number | null = plan.intervalo_km ?? null
  let effectiveIntervalMonths: number | null = plan.intervalo_meses ?? null
  let reducaoSeveraAtiva = false

  if (plan.tipo_regra === 'marco_fixo') {
    if (!lastExecution && plan.primeiro_marco_km && plan.primeiro_marco_km > 0) {
      nextMarcoKm = plan.primeiro_marco_km
      const tolKm = Math.max(0, plan.tolerancia_primeiro_km ?? 100)
      janelaKmMin = Math.max(0, nextMarcoKm - tolKm)
      janelaKmMax = nextMarcoKm + tolKm
      effectiveIntervalKm = plan.primeiro_marco_km

      if (plan.primeiro_prazo_meses && plan.primeiro_prazo_meses > 0 && deliveryBaseDate) {
        effectiveIntervalMonths = plan.primeiro_prazo_meses
        proximaDataIso = addMonthsToIsoDate(deliveryBaseDate, plan.primeiro_prazo_meses)
        const tolDays = Math.max(0, plan.tolerancia_primeiro_dias ?? 9)
        if (proximaDataIso) {
          janelaDataMinIso = addDaysToIsoDate(proximaDataIso, -tolDays)
          janelaDataMaxIso = addDaysToIsoDate(proximaDataIso, tolDays)
        }
      }
    } else {
      const stepKm = plan.intervalo_km && plan.intervalo_km > 0 ? plan.intervalo_km : null
      effectiveIntervalKm = stepKm
      if (stepKm) {
        if (!lastExecution) {
          nextMarcoKm = stepKm
        } else {
          const lastMarco = resolveLastCompletedMarco(lastExecution, plan, stepKm)
          nextMarcoKm = lastMarco < stepKm ? stepKm : lastMarco + stepKm
        }
        const tolKm = Math.max(0, plan.tolerancia_km ?? 500)
        janelaKmMin = Math.max(0, nextMarcoKm - tolKm)
        janelaKmMax = nextMarcoKm + tolKm
      }

      const stepMonths =
        plan.intervalo_meses && plan.intervalo_meses > 0 ? plan.intervalo_meses : null
      effectiveIntervalMonths = stepMonths
      const baseDate = lastExecution ? lastExecution.data_realizacao : deliveryBaseDate
      if (stepMonths && baseDate) {
        proximaDataIso = addMonthsToIsoDate(baseDate, stepMonths)
        const tolDays = Math.max(0, plan.tolerancia_dias ?? 18)
        if (proximaDataIso) {
          janelaDataMinIso = addDaysToIsoDate(proximaDataIso, -tolDays)
          janelaDataMaxIso = addDaysToIsoDate(proximaDataIso, tolDays)
        }
      }
    }
  } else {
    reducaoSeveraAtiva = Boolean(vehicle.modo_uso_severo && plan.severo_reduz_metade)
    effectiveIntervalKm =
      plan.intervalo_km && plan.intervalo_km > 0
        ? reducaoSeveraAtiva
          ? Math.max(100, Math.round(plan.intervalo_km / 2))
          : plan.intervalo_km
        : null

    effectiveIntervalMonths =
      plan.intervalo_meses && plan.intervalo_meses > 0
        ? reducaoSeveraAtiva
          ? Math.max(1, Math.round(plan.intervalo_meses / 2))
          : plan.intervalo_meses
        : null

    if (effectiveIntervalKm) {
      const baseOdo = lastExecution ? lastExecution.odo_km : 0
      nextMarcoKm = baseOdo + effectiveIntervalKm
    }

    const baseDate = lastExecution ? lastExecution.data_realizacao : deliveryBaseDate
    if (effectiveIntervalMonths && baseDate) {
      proximaDataIso = addMonthsToIsoDate(baseDate, effectiveIntervalMonths)
    }
  }

  const kmRestantes =
    currentOdoKm !== null && nextMarcoKm !== null ? nextMarcoKm - currentOdoKm : null
  const diasRestantes = proximaDataIso ? diffDaysIso(today, proximaDataIso) : null

  if (nextMarcoKm === null && proximaDataIso === null) {
    return {
      plan,
      status: 'sem_base',
      statusLabel: 'Sem base',
      reason: 'Configure intervalo em km ou data de entrega para calcular.',
      lastExecution,
      nextMarcoKm,
      janelaKmMin,
      janelaKmMax,
      kmRestantes,
      proximaDataIso,
      janelaDataMinIso,
      janelaDataMaxIso,
      diasRestantes,
      effectiveIntervalKm,
      effectiveIntervalMonths,
      reducaoSeveraAtiva,
    }
  }

  const kmOverdue =
    currentOdoKm !== null &&
    ((janelaKmMax !== null && currentOdoKm > janelaKmMax) ||
      (janelaKmMax === null && nextMarcoKm !== null && currentOdoKm > nextMarcoKm))

  const dateOverdue =
    (janelaDataMaxIso !== null && today > janelaDataMaxIso) ||
    (janelaDataMaxIso === null && proximaDataIso !== null && today > proximaDataIso)

  const kmAttentionThreshold = Math.min(
    500,
    Math.max(150, Math.round((effectiveIntervalKm ?? nextMarcoKm ?? 5000) * 0.15)),
  )
  const kmAttention =
    currentOdoKm !== null &&
    ((janelaKmMin !== null && currentOdoKm >= janelaKmMin) ||
      (kmRestantes !== null && kmRestantes <= kmAttentionThreshold))

  const dateAttention =
    (janelaDataMinIso !== null && today >= janelaDataMinIso) ||
    (diasRestantes !== null && diasRestantes <= 30)

  let status: MaintenanceAlertStatus = 'em_dia'
  let statusLabel = 'Em dia'
  let reason = 'Dentro do prazo e quilometragem previstos.'

  if (kmOverdue || dateOverdue) {
    status = 'vencido'
    statusLabel = 'Vencido'
    if (kmOverdue && nextMarcoKm !== null && currentOdoKm !== null) {
      const limitKm = janelaKmMax ?? nextMarcoKm
      reason = `Ultrapassou o limite de ${limitKm.toLocaleString('pt-BR')} km (${(currentOdoKm - limitKm).toLocaleString('pt-BR')} km além).`
    } else if (proximaDataIso) {
      reason = `Prazo máximo vencido${janelaDataMaxIso ? ` (limite ${janelaDataMaxIso})` : ''}.`
    }
  } else if (kmAttention || dateAttention) {
    status = 'atencao'
    statusLabel = 'Atenção'
    if (kmAttention && kmRestantes !== null && nextMarcoKm !== null) {
      reason =
        kmRestantes > 0
          ? `Faltam ${kmRestantes.toLocaleString('pt-BR')} km para ${nextMarcoKm.toLocaleString('pt-BR')} km.`
          : `Dentro da janela de tolerância do marco ${nextMarcoKm.toLocaleString('pt-BR')} km.`
    } else if (diasRestantes !== null) {
      reason =
        diasRestantes >= 0
          ? `Faltam ${diasRestantes} dia(s) para o prazo previsto.`
          : 'Dentro da margem de tolerância de prazo.'
    }
  } else if (kmRestantes !== null && nextMarcoKm !== null) {
    reason = `Faltam ${kmRestantes.toLocaleString('pt-BR')} km para ${nextMarcoKm.toLocaleString('pt-BR')} km.`
  } else if (diasRestantes !== null) {
    reason = `Faltam ${diasRestantes} dia(s) para a próxima verificação.`
  }

  return {
    plan,
    status,
    statusLabel,
    reason,
    lastExecution,
    nextMarcoKm,
    janelaKmMin,
    janelaKmMax,
    kmRestantes,
    proximaDataIso,
    janelaDataMinIso,
    janelaDataMaxIso,
    diasRestantes,
    effectiveIntervalKm,
    effectiveIntervalMonths,
    reducaoSeveraAtiva,
  }
}

const STATUS_PRIORITY: Record<MaintenanceAlertStatus, number> = {
  vencido: 0,
  atencao: 1,
  em_dia: 2,
  sem_base: 3,
}

export function evaluateAllMaintenancePlans(
  plans: readonly MaintenancePlanRecord[],
  vehicle: MaintenanceVehicleContext,
  maintenances: readonly MaintenanceRecord[],
  currentOdoKm: number | null,
  todayIso?: string,
): EvaluatedMaintenancePlan[] {
  return plans
    .filter((p) => p.ativo)
    .map((p) => evaluateMaintenancePlan(p, vehicle, maintenances, currentOdoKm, todayIso))
    .sort((a, b) => {
      const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]
      if (prioDiff !== 0) {
        return prioDiff
      }
      if (a.kmRestantes !== null && b.kmRestantes !== null && a.kmRestantes !== b.kmRestantes) {
        return a.kmRestantes - b.kmRestantes
      }
      if (a.diasRestantes !== null && b.diasRestantes !== null && a.diasRestantes !== b.diasRestantes) {
        return a.diasRestantes - b.diasRestantes
      }
      return a.plan.ordem - b.plan.ordem
    })
}

export function summarizeMaintenance(
  evaluatedPlans: readonly EvaluatedMaintenancePlan[],
  maintenances: readonly MaintenanceRecord[],
  odoAtualKm: number | null,
): MaintenanceSummary {
  let totalGasto = 0
  for (const item of maintenances) {
    totalGasto += Number(item.valor_total) || 0
  }

  const vencidos = evaluatedPlans.filter((p) => p.status === 'vencido').length
  const atencao = evaluatedPlans.filter((p) => p.status === 'atencao').length
  const emDia = evaluatedPlans.filter((p) => p.status === 'em_dia').length
  const semBase = evaluatedPlans.filter((p) => p.status === 'sem_base').length

  const proximoAlerta =
    evaluatedPlans.find((p) => p.status === 'vencido' || p.status === 'atencao') ??
    evaluatedPlans[0] ??
    null

  return {
    totalRegistros: maintenances.length,
    totalGasto,
    custoPorKm: odoAtualKm && odoAtualKm > 0 && totalGasto > 0 ? totalGasto / odoAtualKm : null,
    odoAtualKm,
    vencidos,
    atencao,
    emDia,
    semBase,
    totalAlertasAtivos: vencidos + atencao,
    proximoAlerta,
  }
}

export function getDefaultMaintenancePresets(
  vehicle: Pick<MaintenanceVehicleContext, 'tipo' | 'marca' | 'modelo' | 'apelido'>,
): DefaultMaintenancePlanPreset[] {
  const combinedText = `${vehicle.marca} ${vehicle.modelo} ${vehicle.apelido}`.toLowerCase()
  const isCfmotoIbex700 =
    combinedText.includes('ibex') || combinedText.includes('700mt') || combinedText.includes('cfmoto')

  if (isCfmotoIbex700) {
    return [
      {
        nome: 'Revisão Periódica Garantia CFMOTO',
        categoria: 'revisao',
        tipo_regra: 'marco_fixo',
        primeiro_marco_km: 1000,
        intervalo_km: 5000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: 3,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 6,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: '1ª em 1.000 km (±100) ou 3 meses (±9d); seguintes a cada 5.000 km (±500) ou 6 meses (±18d) da última revisão. Tolerância oficial do Termo: ±10%.',
        ordem: 1,
      },
      {
        nome: 'Óleo do Motor SAE 10W-40 + Arruela do Bujão ▲',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 5000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 250,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 6,
        tolerancia_dias: 18,
        severo_reduz_metade: true,
        especificacao: 'Revisão A (Pág. 12): SAE 10W-40 API SJ ou superior, JASO MA2 (2,4 L com filtro) + arruela do bujão de drenagem.',
        ordem: 2,
      },
      {
        nome: 'Filtro de Óleo do Motor ▲',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 5000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 250,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 6,
        tolerancia_dias: 18,
        severo_reduz_metade: true,
        especificacao: 'Revisão A (Pág. 12): substituir em todas as trocas de óleo.',
        ordem: 3,
      },
      {
        nome: 'Limpeza, Lubrificação e Tensão da Corrente ▲',
        categoria: 'transmissao',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 1000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 200,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: null,
        tolerancia_dias: 15,
        severo_reduz_metade: true,
        especificacao: 'Folga padrão de 30 a 40 mm; limpar e lubrificar após chuva/poeira.',
        ordem: 4,
      },
      {
        nome: 'Velas de Ignição (CR8EI)',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 10000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 12,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Revisão B (Pág. 12): 10.000 km / 12m e 30.000 km / 36m · NGK CR8EI (folga 0,7–0,8 mm).',
        ordem: 5,
      },
      {
        nome: 'Filtro de Ar do Motor ▲',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 20000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: true,
        especificacao: 'Revisão C (Pág. 12): 20.000 km ou 24 meses (40k/48m). Inspeção frequente em uso severo/terra.',
        ordem: 6,
      },
      {
        nome: 'Kit de Amortecedores Dianteiros ▲',
        categoria: 'suspensao',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 20000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: true,
        especificacao: 'Revisão C (Pág. 12): kit de manutenção para amortecedores dianteiros (retentores e fluido) a cada 20.000 km ou 24 meses.',
        ordem: 7,
      },
      {
        nome: 'Filtro de Combustível',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 20000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Revisão C (Pág. 12): 20.000 km ou 24 meses (*conforme aplicabilidade do modelo).',
        ordem: 8,
      },
      {
        nome: 'Fluido de Freio (DOT 4)',
        categoria: 'fluidos',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 20000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Revisão C (Pág. 12): DOT 4 (dianteiro e traseiro) a cada 20.000 km ou 24 meses.',
        ordem: 9,
      },
      {
        nome: 'Líquido de Arrefecimento (OAT Orgânico)',
        categoria: 'fluidos',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 20000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Revisão C (Pág. 12): aditivo orgânico OAT pronto para uso a cada 20.000 km ou 24 meses.',
        ordem: 10,
      },
      {
        nome: 'Pastilhas de Freio (Diant./Tras.) ▲',
        categoria: 'freios',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 10000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: null,
        tolerancia_dias: 18,
        severo_reduz_metade: true,
        especificacao: 'Inspeção visual a cada 5.000 km; troca preventiva conforme espessura.',
        ordem: 11,
      },
      {
        nome: 'Junta de Borracha da Tampa de Válvulas',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 40000,
        tolerancia_primeiro_km: 100,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 9,
        intervalo_meses: 48,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Item 10 oficial (Pág. 12): substituir a cada 40.000 km ou 48 meses.',
        ordem: 12,
      },
    ]
  }

  if (vehicle.tipo === 'carro') {
    return [
      {
        nome: 'Revisão Periódica Concessionária',
        categoria: 'revisao',
        tipo_regra: 'marco_fixo',
        primeiro_marco_km: 10000,
        intervalo_km: 10000,
        tolerancia_primeiro_km: 500,
        tolerancia_km: 1000,
        primeiro_prazo_meses: 12,
        tolerancia_primeiro_dias: 15,
        intervalo_meses: 12,
        tolerancia_dias: 15,
        severo_reduz_metade: false,
        especificacao: 'Marcos fixos anuais ou a cada 10.000 km.',
        ordem: 1,
      },
      {
        nome: 'Óleo e Filtro do Motor ▲',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 10000,
        tolerancia_primeiro_km: 500,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 15,
        intervalo_meses: 12,
        tolerancia_dias: 15,
        severo_reduz_metade: true,
        especificacao: 'Seguir viscosidade e norma do manual do veículo.',
        ordem: 2,
      },
      {
        nome: 'Alinhamento, Balanceamento e Rodízio ▲',
        categoria: 'pneus',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 10000,
        tolerancia_primeiro_km: 500,
        tolerancia_km: 500,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 15,
        intervalo_meses: null,
        tolerancia_dias: 15,
        severo_reduz_metade: true,
        especificacao: 'Rodízio e geometria para desgaste uniforme dos pneus.',
        ordem: 3,
      },
      {
        nome: 'Filtros (Ar / Cabine / Combustível) ▲',
        categoria: 'motor',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: 15000,
        tolerancia_primeiro_km: 500,
        tolerancia_km: 1000,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 15,
        intervalo_meses: 12,
        tolerancia_dias: 15,
        severo_reduz_metade: true,
        especificacao: 'Troca antecipada se rodar muito em estrada de terra/trânsito intenso.',
        ordem: 4,
      },
      {
        nome: 'Fluido de Freio (DOT 4)',
        categoria: 'fluidos',
        tipo_regra: 'odometro_real',
        primeiro_marco_km: null,
        intervalo_km: null,
        tolerancia_primeiro_km: 500,
        tolerancia_km: 1000,
        primeiro_prazo_meses: null,
        tolerancia_primeiro_dias: 15,
        intervalo_meses: 24,
        tolerancia_dias: 18,
        severo_reduz_metade: false,
        especificacao: 'Substituição completa a cada 2 anos.',
        ordem: 5,
      },
    ]
  }

  return [
    {
      nome: 'Revisão Periódica de Garantia',
      categoria: 'revisao',
      tipo_regra: 'marco_fixo',
      primeiro_marco_km: 1000,
      intervalo_km: 5000,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 500,
      primeiro_prazo_meses: 3,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: 6,
      tolerancia_dias: 18,
      severo_reduz_metade: false,
      especificacao: 'Ajuste os marcos conforme o manual da sua motocicleta.',
      ordem: 1,
    },
    {
      nome: 'Óleo e Filtro do Motor ▲',
      categoria: 'motor',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: 3000,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 250,
      primeiro_prazo_meses: null,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: 6,
      tolerancia_dias: 15,
      severo_reduz_metade: true,
      especificacao: 'Óleo 4T JASO MA2 dentro da viscosidade do fabricante.',
      ordem: 2,
    },
    {
      nome: 'Corrente (Limpeza e Lubrificação) ▲',
      categoria: 'transmissao',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: 1000,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 200,
      primeiro_prazo_meses: null,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: null,
      tolerancia_dias: 15,
      severo_reduz_metade: true,
      especificacao: 'Conferir folga da relação e lubrificar periodicamente.',
      ordem: 3,
    },
    {
      nome: 'Pastilhas de Freio ▲',
      categoria: 'freios',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: 10000,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 500,
      primeiro_prazo_meses: null,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: null,
      tolerancia_dias: 18,
      severo_reduz_metade: true,
      especificacao: 'Verificar desgaste nas revisões e antes de viagens longas.',
      ordem: 4,
    },
    {
      nome: 'Fluido de Freio (DOT 4)',
      categoria: 'fluidos',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: null,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 500,
      primeiro_prazo_meses: null,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: 24,
      tolerancia_dias: 18,
      severo_reduz_metade: false,
      especificacao: 'Substituir fluido a cada 24 meses.',
      ordem: 5,
    },
  ]
}

