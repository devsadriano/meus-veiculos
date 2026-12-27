import type { Tables } from '~/types/database.types'
import {
  diffDaysIso,
  type EvaluatedMaintenancePlan,
} from './maintenanceCalculations'
import type { EvaluatedVehicleRoutine } from './routineAlerts'
import {
  getComponentPositionLabel,
  getComponentTypeLabel,
  getDocumentTypeLabel,
  type EvaluatedVehicleComponent,
  type EvaluatedVehicleDocument,
} from './vehicleLifecycle'

export type NotificationCategory =
  | 'rotinas_periodicas'
  | 'manutencao_planos'
  | 'componentes_pneus'
  | 'documentos_vencimentos'
  | 'viagens_lembretes'
  | 'system'

export interface PushPayload {
  title: string
  message: string
  url?: string
  icon?: string
  badge?: string
  tag?: string
}

export interface NotificationPreferences {
  user_id: string
  push_enabled: boolean
  rotinas_periodicas: boolean
  manutencao_planos: boolean
  componentes_pneus: boolean
  documentos_vencimentos: boolean
  viagens_lembretes?: boolean
  antecedencia_km: number
  antecedencia_docs_dias: number
  horario_preferido: number
  fuso_horario: string
  updated_at?: string
}

export interface UserNotification {
  id: string
  user_id: string
  veiculo_id: string | null
  category: NotificationCategory
  title: string
  message: string
  url: string
  read_at: string | null
  created_at: string
}

export interface VehicleAlertCandidate {
  dedupeKey: string
  category: Exclude<NotificationCategory, 'system'>
  title: string
  message: string
  url: string
  tag: string
}

export const DEFAULT_NOTIFICATION_PREFERENCES: Omit<NotificationPreferences, 'user_id'> = {
  push_enabled: true,
  rotinas_periodicas: true,
  manutencao_planos: true,
  componentes_pneus: true,
  documentos_vencimentos: true,
  viagens_lembretes: true,
  antecedencia_km: 500,
  antecedencia_docs_dias: 30,
  horario_preferido: 8,
  fuso_horario: 'America/Sao_Paulo',
}

function getVehicleBadgeLabel(vehicle: Pick<Tables<'veiculos'>, 'tipo' | 'apelido'>): string {
  const emoji = vehicle.tipo === 'carro' ? '🚗' : '🏍️'
  return `${emoji} ${vehicle.apelido}`
}

function formatPsiPair(front: number | null, rear: number | null): string | null {
  const hasFront = typeof front === 'number' && Number.isFinite(front) && front > 0
  const hasRear = typeof rear === 'number' && Number.isFinite(rear) && rear > 0
  if (!hasFront && !hasRear) {
    return null
  }
  const fmt = (val: number) =>
    Number.isInteger(val) ? String(val) : val.toFixed(1).replace('.', ',')
  return `${hasFront ? fmt(front!) : '—'} / ${hasRear ? fmt(rear!) : '—'} psi`
}

export function isUserPreferredHourNow(
  horarioPreferido: number | null | undefined,
  fusoHorario: string | null | undefined,
  nowDate = new Date(),
): boolean {
  const targetHour =
    typeof horarioPreferido === 'number' &&
    Number.isFinite(horarioPreferido) &&
    horarioPreferido >= 0 &&
    horarioPreferido <= 23
      ? Math.round(horarioPreferido)
      : 8

  const tz =
    typeof fusoHorario === 'string' && fusoHorario.trim()
      ? fusoHorario.trim()
      : 'America/Sao_Paulo'

  const getHourInZone = (zone: string): number => {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(nowDate)
    const parsed = Number.parseInt(formatted, 10)
    return Number.isFinite(parsed) ? parsed % 24 : nowDate.getUTCHours()
  }

  try {
    return getHourInZone(tz) === targetHour
  } catch {
    try {
      return getHourInZone('America/Sao_Paulo') === targetHour
    } catch {
      return nowDate.getUTCHours() === targetHour
    }
  }
}

function getEpochWeekIndex(isoDate: string): number {
  const days = diffDaysIso('1970-01-01', isoDate) ?? 0
  return Math.floor(Math.max(0, days) / 7)
}

export function buildTripReminderAlertCandidates(params: {
  vehicle: Pick<Tables<'veiculos'>, 'id' | 'tipo' | 'apelido'>
  trips: ReadonlyArray<
    Pick<Tables<'viagens'>, 'id' | 'titulo' | 'origem' | 'destino' | 'status' | 'data_prevista_inicio'>
  >
  pendingChecklistByTripId?: Readonly<Record<string, number>>
  preferences: Omit<NotificationPreferences, 'user_id'>
  todayIso: string
}): VehicleAlertCandidate[] {
  if (params.preferences.viagens_lembretes === false) {
    return []
  }

  const candidates: VehicleAlertCandidate[] = []
  const vehicleLabel = getVehicleBadgeLabel(params.vehicle)

  for (const trip of params.trips) {
    if (trip.status !== 'planejada' || !trip.data_prevista_inicio) {
      continue
    }
    const startIso = trip.data_prevista_inicio.slice(0, 10)
    const diasRestantes = diffDaysIso(params.todayIso, startIso)
    if (diasRestantes === null) {
      continue
    }

    const routeLabel =
      trip.origem || trip.destino
        ? `Rota: ${trip.origem || 'Origem'} → ${trip.destino || 'Destino'}. `
        : ''
    const pendingCount = params.pendingChecklistByTripId?.[trip.id] ?? 0

    if (diasRestantes === 1) {
      const checklistMsg =
        pendingCount > 0
          ? `Faltam ${pendingCount} item(ns) no checklist para revisar antes de sair.`
          : 'Checklist 100% pronto! Confira calibragem e documentos.'

      candidates.push({
        dedupeKey: `trip:${trip.id}:${startIso}:d1`,
        category: 'viagens_lembretes',
        title: `${vehicleLabel} — Viagem amanhã: ${trip.titulo}`,
        message: `${routeLabel}${checklistMsg}`,
        url: `/viagem?id=${trip.id}`,
        tag: `trip-${trip.id}-d1`,
      })
    } else if (diasRestantes === 0) {
      candidates.push({
        dedupeKey: `trip:${trip.id}:${startIso}:d0`,
        category: 'viagens_lembretes',
        title: `${vehicleLabel} — Hoje é dia de estrada: ${trip.titulo}`,
        message: `${routeLabel}Abra o roadbook e toque em Iniciar Viagem para vincular abastecimentos e fotos.`,
        url: `/viagem?id=${trip.id}`,
        tag: `trip-${trip.id}-d0`,
      })
    }
  }

  return candidates
}

export function buildVehicleAlertCandidates(params: {
  vehicle: Pick<
    Tables<'veiculos'>,
    'id' | 'tipo' | 'apelido' | 'pressao_dianteiro_psi' | 'pressao_traseiro_psi'
  >
  evaluatedRoutines: readonly EvaluatedVehicleRoutine[]
  evaluatedPlans: readonly EvaluatedMaintenancePlan[]
  evaluatedComponents: readonly EvaluatedVehicleComponent[]
  evaluatedDocuments: readonly EvaluatedVehicleDocument[]
  plannedTrips?: ReadonlyArray<
    Pick<Tables<'viagens'>, 'id' | 'titulo' | 'origem' | 'destino' | 'status' | 'data_prevista_inicio'>
  >
  pendingChecklistByTripId?: Readonly<Record<string, number>>
  preferences: Omit<NotificationPreferences, 'user_id'>
  todayIso: string
}): VehicleAlertCandidate[] {
  const {
    vehicle,
    evaluatedRoutines,
    evaluatedPlans,
    evaluatedComponents,
    evaluatedDocuments,
    preferences,
    todayIso,
  } = params

  const candidates: VehicleAlertCandidate[] = []
  const vehicleLabel = getVehicleBadgeLabel(vehicle)
  const psiPair = formatPsiPair(vehicle.pressao_dianteiro_psi, vehicle.pressao_traseiro_psi)
  const weekBucket = getEpochWeekIndex(todayIso)

  // 1. Rotinas periódicas (calibragem, água, corrente, nível de óleo) — separadas por item
  if (preferences.rotinas_periodicas) {
    for (const item of evaluatedRoutines) {
      if (!item.routine.ativo || !item.routine.notificar_push) {
        continue
      }
      if (item.diasRestantes === null || item.diasRestantes > 0) {
        continue
      }

      const overdueDays = Math.abs(item.diasRestantes)
      const reminderStep = Math.floor(overdueDays / 3)
      const pressureNote =
        item.routine.codigo === 'calibragem_pneus' && psiPair
          ? ` Pressão a frio: ${psiPair}.`
          : ''
      const elapsedDays = item.diasDesdeVerificacao ?? item.routine.intervalo_dias

      candidates.push({
        dedupeKey: `routine:${item.routine.id}:${item.routine.ultima_verificacao_em}:r${reminderStep}`,
        category: 'rotinas_periodicas',
        title: `${vehicleLabel} — ${item.routine.titulo}`,
        message:
          overdueDays === 0
            ? `Completou ${elapsedDays} dia(s) desde a última verificação.${pressureNote}`
            : `Vencida há ${overdueDays} dia(s) (ciclo de ${item.routine.intervalo_dias}d).${pressureNote}`,
        url: '/garagem?tab=manutencao&sub=rotinas',
        tag: `routine-${item.routine.id}`,
      })
    }
  }

  // 2. Planos de manutenção / Garantia (troca de óleo, revisão periódica, etc.)
  if (preferences.manutencao_planos) {
    const warnKmThreshold = Math.max(50, preferences.antecedencia_km || 500)
    for (const item of evaluatedPlans) {
      if (!item.plan.ativo) {
        continue
      }
      const baseExecId = item.lastExecution?.id ?? 'init'
      const isKmSoon = item.kmRestantes !== null && item.kmRestantes <= warnKmThreshold
      const isDateSoon = item.diasRestantes !== null && item.diasRestantes <= 15

      if (item.status === 'vencido') {
        candidates.push({
          dedupeKey: `plan:${item.plan.id}:${baseExecId}:overdue:w${weekBucket}`,
          category: 'manutencao_planos',
          title: `${vehicleLabel} — ${item.plan.nome} (Vencido)`,
          message: item.reason,
          url: '/garagem?tab=manutencao&sub=garantia',
          tag: `plan-${item.plan.id}`,
        })
      } else if (item.status === 'atencao' || isKmSoon || isDateSoon) {
        const message =
          item.kmRestantes !== null && item.nextMarcoKm !== null && item.kmRestantes > 0
            ? `Faltam ${item.kmRestantes.toLocaleString('pt-BR')} km para ${item.nextMarcoKm.toLocaleString('pt-BR')} km.`
            : item.reason
        candidates.push({
          dedupeKey: `plan:${item.plan.id}:${baseExecId}:warn`,
          category: 'manutencao_planos',
          title: `${vehicleLabel} — ${item.plan.nome}`,
          message,
          url: '/garagem?tab=manutencao&sub=garantia',
          tag: `plan-${item.plan.id}`,
        })
      }
    }
  }

  // 3. Componentes / Pneus / Bateria
  if (preferences.componentes_pneus) {
    for (const item of evaluatedComponents) {
      const comp = item.component
      if (comp.status !== 'ativo') {
        continue
      }
      const isTire = comp.tipo_componente === 'pneu'
      const pos =
        comp.posicao !== 'unico' ? ` (${getComponentPositionLabel(comp.posicao)})` : ''
      const compTitle = `${getComponentTypeLabel(comp.tipo_componente)} ${comp.marca}${pos}`
      const subParam = isTire ? 'pneus' : 'pecas'

      if (item.latestBatteryVolts !== null && item.latestBatteryVolts < 12.0) {
        candidates.push({
          dedupeKey: `comp:${comp.id}:lowv:${todayIso}`,
          category: 'componentes_pneus',
          title: `${vehicleLabel} — Bateria com tensão baixa`,
          message: `Leitura de ${item.latestBatteryVolts.toFixed(1).replace('.', ',')}V no painel. Verifique carga ou bateria.`,
          url: `/garagem?tab=manutencao&sub=${subParam}`,
          tag: `comp-${comp.id}-lowv`,
        })
        continue
      }

      if (item.status === 'vencido') {
        candidates.push({
          dedupeKey: `comp:${comp.id}:overdue:w${weekBucket}`,
          category: 'componentes_pneus',
          title: `${vehicleLabel} — ${compTitle}`,
          message: item.reason,
          url: `/garagem?tab=manutencao&sub=${subParam}`,
          tag: `comp-${comp.id}`,
        })
      } else if (item.status === 'atencao') {
        candidates.push({
          dedupeKey: `comp:${comp.id}:warn`,
          category: 'componentes_pneus',
          title: `${vehicleLabel} — ${compTitle}`,
          message: item.reason,
          url: `/garagem?tab=manutencao&sub=${subParam}`,
          tag: `comp-${comp.id}`,
        })
      }
    }
  }

  // 4. Documentos (Seguro, IPVA, Licenciamento, CNH)
  if (preferences.documentos_vencimentos) {
    const warnDaysThreshold = Math.max(1, preferences.antecedencia_docs_dias || 30)
    for (const item of evaluatedDocuments) {
      const doc = item.document
      if (item.diasRestantes === null) {
        continue
      }
      const docLabel = `${doc.titulo} (${getDocumentTypeLabel(doc.tipo)})`

      if (item.diasRestantes < 0) {
        candidates.push({
          dedupeKey: `doc:${doc.id}:overdue:w${weekBucket}`,
          category: 'documentos_vencimentos',
          title: `${vehicleLabel} — ${docLabel} vencido`,
          message: item.reason,
          url: '/garagem?tab=manutencao&sub=docs',
          tag: `doc-${doc.id}`,
        })
      } else if (item.diasRestantes === 0) {
        candidates.push({
          dedupeKey: `doc:${doc.id}:${doc.data_vencimento}:d0`,
          category: 'documentos_vencimentos',
          title: `${vehicleLabel} — ${docLabel} vence hoje!`,
          message: `Documento vence hoje (${doc.data_vencimento}).`,
          url: '/garagem?tab=manutencao&sub=docs',
          tag: `doc-${doc.id}`,
        })
      } else if (item.diasRestantes <= 7) {
        candidates.push({
          dedupeKey: `doc:${doc.id}:${doc.data_vencimento}:d7`,
          category: 'documentos_vencimentos',
          title: `${vehicleLabel} — ${docLabel} vence em ${item.diasRestantes} dia(s)`,
          message: item.reason,
          url: '/garagem?tab=manutencao&sub=docs',
          tag: `doc-${doc.id}`,
        })
      } else if (item.diasRestantes <= warnDaysThreshold) {
        candidates.push({
          dedupeKey: `doc:${doc.id}:${doc.data_vencimento}:d${warnDaysThreshold}`,
          category: 'documentos_vencimentos',
          title: `${vehicleLabel} — ${docLabel} próximo do vencimento`,
          message: item.reason,
          url: '/garagem?tab=manutencao&sub=docs',
          tag: `doc-${doc.id}`,
        })
      }
    }
  }

  // 5. Lembretes de viagem (1 dia antes e no dia da saída)
  if (params.plannedTrips && params.plannedTrips.length > 0) {
    candidates.push(
      ...buildTripReminderAlertCandidates({
        vehicle,
        trips: params.plannedTrips,
        pendingChecklistByTripId: params.pendingChecklistByTripId,
        preferences,
        todayIso,
      }),
    )
  }

  return candidates
}

export interface ProExpirationAlertCandidate {
  dedupeKey: string
  title: string
  message: string
  url: string
  tag: string
}

export function buildProExpirationAlertCandidate(params: {
  userId: string
  proAteIso: string | null | undefined
  todayIso: string
}): ProExpirationAlertCandidate | null {
  if (!params.proAteIso || typeof params.proAteIso !== 'string') {
    return null
  }
  const proDate = params.proAteIso.slice(0, 10)
  const diasRestantes = diffDaysIso(params.todayIso, proDate)
  if (diasRestantes === null) {
    return null
  }

  if (diasRestantes >= 1 && diasRestantes <= 5) {
    return {
      dedupeKey: `pro_expiring:${params.userId}:${proDate}`,
      title: `Seu Plano Pro encerra em ${diasRestantes} dia${diasRestantes === 1 ? '' : 's'}`,
      message:
        'Se o Meus Veículos continua te ajudando, renove seu apoio para manter 40 leituras de foto e 60 consultas de IA por dia.',
      url: '/apoiar',
      tag: `pro-expiring-${proDate}`,
    }
  }

  if (diasRestantes < 0 && diasRestantes >= -3) {
    return {
      dedupeKey: `pro_expired:${params.userId}:${proDate}`,
      title: 'Seu período Plano Pro foi encerrado',
      message:
        'Sua conta voltou para o Plano Grátis (seus veículos e dados continuam salvos). Toque aqui se quiser renovar o apoio.',
      url: '/apoiar',
      tag: `pro-expired-${proDate}`,
    }
  }

  return null
}

