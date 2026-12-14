import type { Tables } from '~/types/database.types'
import {
  addDaysToIsoDate,
  diffDaysIso,
  type MaintenanceAlertStatus,
} from './maintenanceCalculations'

export type VehicleRoutineRecord = Tables<'rotinas_veiculo'>

export interface RoutineVehicleContext {
  tipo: string
  marca: string
  modelo: string
  apelido: string
  pressao_dianteiro_psi?: number | null
  pressao_traseiro_psi?: number | null
}

export interface DefaultRoutinePreset {
  codigo: string
  titulo: string
  descricao: string
  intervalo_dias: number
  intervalo_recomendado_dias: number
  dica_recomendacao: string
  ordem: number
}

export interface EvaluatedVehicleRoutine {
  routine: VehicleRoutineRecord
  status: MaintenanceAlertStatus
  statusLabel: string
  reason: string
  proximaDataIso: string | null
  diasRestantes: number | null
  diasDesdeVerificacao: number | null
}

export interface RoutineIntervalAdvisory {
  level: 'ok' | 'acima'
  message: string | null
}

function todayUtcIso(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatPressurePair(front?: number | null, rear?: number | null): string | null {
  const hasFront = typeof front === 'number' && Number.isFinite(front) && front > 0
  const hasRear = typeof rear === 'number' && Number.isFinite(rear) && rear > 0
  if (!hasFront && !hasRear) {
    return null
  }
  const fmt = (val: number) =>
    Number.isInteger(val) ? String(val) : val.toFixed(1).replace('.', ',')
  return `${hasFront ? fmt(front!) : '—'} / ${hasRear ? fmt(rear!) : '—'} psi`
}

export function getDefaultRoutinePresets(
  vehicle: RoutineVehicleContext,
): DefaultRoutinePreset[] {
  const pressureLabel = formatPressurePair(
    vehicle.pressao_dianteiro_psi,
    vehicle.pressao_traseiro_psi,
  )
  const pressureHint = pressureLabel
    ? ` Pressão a frio cadastrada: ${pressureLabel}.`
    : ''

  if (vehicle.tipo === 'carro') {
    return [
      {
        codigo: 'calibragem_pneus',
        titulo: 'Calibrar Pneus (e Estepe)',
        descricao: `Conferir pressão dos 4 pneus e estepe com os pneus frios.${pressureHint}`,
        intervalo_dias: 15,
        intervalo_recomendado_dias: 15,
        dica_recomendacao:
          'Recomendado a cada 15 dias (pneus perdem cerca de 1 a 2 psi/mês e alteram consumo e segurança).',
        ordem: 1,
      },
      {
        codigo: 'agua_arrefecimento',
        titulo: 'Verificar Água / Arrefecimento e Limpador',
        descricao: 'Conferir nível do líquido de arrefecimento e reservatório do limpador de para-brisa.',
        intervalo_dias: 15,
        intervalo_recomendado_dias: 15,
        dica_recomendacao:
          'Recomendado a cada 15 dias com o motor frio. Nunca abra o reservatório com o motor quente.',
        ordem: 2,
      },
      {
        codigo: 'nivel_oleo',
        titulo: 'Conferir Nível do Óleo do Motor',
        descricao: 'Verificar vareta do óleo em piso plano com o motor frio ou após repouso.',
        intervalo_dias: 30,
        intervalo_recomendado_dias: 30,
        dica_recomendacao:
          'Recomendado a cada 30 dias e antes de pegar estrada.',
        ordem: 3,
      },
    ]
  }

  return [
    {
      codigo: 'calibragem_pneus',
      titulo: 'Calibrar Pneus',
      descricao: `Conferir pressão dianteiro/traseiro com os pneus frios.${pressureHint}`,
      intervalo_dias: 15,
      intervalo_recomendado_dias: 15,
      dica_recomendacao:
        'Recomendado a cada 15 dias (pneus de moto são muito sensíveis à perda de 1 a 2 psi).',
      ordem: 1,
    },
    {
      codigo: 'corrente',
      titulo: 'Lubrificar e Conferir Corrente',
      descricao: 'Limpar se necessário, lubrificar os elos e conferir folga da relação.',
      intervalo_dias: 15,
      intervalo_recomendado_dias: 15,
      dica_recomendacao:
        'Recomendado a cada 15 dias ou 500–1.000 km (e sempre após rodar na chuva ou poeira).',
      ordem: 2,
    },
    {
      codigo: 'agua_arrefecimento',
      titulo: 'Verificar Água / Arrefecimento',
      descricao: 'Conferir nível do líquido de arrefecimento no reservatório de expansão.',
      intervalo_dias: 15,
      intervalo_recomendado_dias: 15,
      dica_recomendacao:
        'Recomendado a cada 15 dias com o motor frio. Desative se sua moto for refrigerada a ar.',
      ordem: 3,
    },
    {
      codigo: 'nivel_oleo',
      titulo: 'Conferir Nível do Óleo do Motor',
      descricao: 'Conferir visor ou vareta do óleo com a moto nivelada na vertical.',
      intervalo_dias: 30,
      intervalo_recomendado_dias: 30,
      dica_recomendacao:
        'Recomendado a cada 30 dias ou antes de viagens longas.',
      ordem: 4,
    },
  ]
}

export function evaluateVehicleRoutine(
  routine: VehicleRoutineRecord,
  todayIso?: string,
): EvaluatedVehicleRoutine {
  const today = (todayIso ?? todayUtcIso()).slice(0, 10)
  const intervalo = Math.max(1, Math.round(Number(routine.intervalo_dias) || 1))
  const proximaDataIso = addDaysToIsoDate(routine.ultima_verificacao_em, intervalo)
  const diasRestantes = proximaDataIso ? diffDaysIso(today, proximaDataIso) : null
  const diasDesdeVerificacao = diffDaysIso(routine.ultima_verificacao_em, today)

  if (diasRestantes === null) {
    return {
      routine,
      status: 'sem_base',
      statusLabel: 'Sem base',
      reason: 'Informe a data da última verificação.',
      proximaDataIso,
      diasRestantes: null,
      diasDesdeVerificacao,
    }
  }

  if (diasRestantes <= 0) {
    const atraso = Math.abs(diasRestantes)
    return {
      routine,
      status: 'vencido',
      statusLabel: diasRestantes === 0 ? 'Hoje' : 'Atrasado',
      reason:
        diasRestantes === 0
          ? `Completou ${intervalo} dia(s) hoje — hora de verificar.`
          : `Atrasado há ${atraso} dia(s) (ciclo de ${intervalo} dia(s)).`,
      proximaDataIso,
      diasRestantes,
      diasDesdeVerificacao,
    }
  }

  const attentionWindow = Math.min(3, Math.max(1, Math.floor(intervalo * 0.2)))
  if (diasRestantes <= attentionWindow) {
    return {
      routine,
      status: 'atencao',
      statusLabel: 'Em breve',
      reason: `Falta${diasRestantes === 1 ? '' : 'm'} ${diasRestantes} dia(s) para a próxima verificação.`,
      proximaDataIso,
      diasRestantes,
      diasDesdeVerificacao,
    }
  }

  return {
    routine,
    status: 'em_dia',
    statusLabel: 'Em dia',
    reason: `Próxima verificação em ${diasRestantes} dia(s).`,
    proximaDataIso,
    diasRestantes,
    diasDesdeVerificacao,
  }
}

const ROUTINE_STATUS_PRIORITY: Record<MaintenanceAlertStatus, number> = {
  vencido: 0,
  atencao: 1,
  em_dia: 2,
  sem_base: 3,
}

export function evaluateAllVehicleRoutines(
  routines: readonly VehicleRoutineRecord[],
  todayIso?: string,
): EvaluatedVehicleRoutine[] {
  return routines
    .filter((r) => r.ativo)
    .map((r) => evaluateVehicleRoutine(r, todayIso))
    .sort((a, b) => {
      const prioDiff = ROUTINE_STATUS_PRIORITY[a.status] - ROUTINE_STATUS_PRIORITY[b.status]
      if (prioDiff !== 0) {
        return prioDiff
      }
      if (a.diasRestantes !== null && b.diasRestantes !== null && a.diasRestantes !== b.diasRestantes) {
        return a.diasRestantes - b.diasRestantes
      }
      return a.routine.ordem - b.routine.ordem
    })
}

export function evaluateRoutineIntervalAdvisory(
  intervaloDias: number | null | undefined,
  intervaloRecomendadoDias: number | null | undefined,
): RoutineIntervalAdvisory {
  if (
    !intervaloDias ||
    !Number.isFinite(intervaloDias) ||
    !intervaloRecomendadoDias ||
    !Number.isFinite(intervaloRecomendadoDias)
  ) {
    return { level: 'ok', message: null }
  }

  const limit = Math.round(intervaloRecomendadoDias * 1.5)
  if (intervaloDias > limit) {
    return {
      level: 'acima',
      message: `Você escolheu ${intervaloDias} dias, acima do recomendado (${intervaloRecomendadoDias} dias). Tudo bem se preferir assim, mas lembre-se de conferir antes de viagens.`,
    }
  }

  return { level: 'ok', message: null }
}

