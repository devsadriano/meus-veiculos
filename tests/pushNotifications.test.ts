import { describe, expect, it } from 'vitest'
import { evaluateAllMaintenancePlans, type MaintenancePlanRecord } from '../app/utils/maintenanceCalculations'
import { evaluateAllVehicleRoutines, type VehicleRoutineRecord } from '../app/utils/routineAlerts'
import { evaluateVehicleComponent, evaluateVehicleDocument, type VehicleComponentRecord, type VehicleDocumentRecord } from '../app/utils/vehicleLifecycle'
import {
  buildProExpirationAlertCandidate,
  buildTripReminderAlertCandidates,
  buildVehicleAlertCandidates,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isUserPreferredHourNow,
} from '../app/utils/pushNotifications'

const vehicle = {
  id: 'v1',
  tipo: 'moto',
  apelido: 'IBEX 700',
  marca: 'CFMOTO',
  modelo: '700MT ADV',
  data_entrega: '2026-09-01',
  data_emissao_nf: null,
  modo_uso_severo: false,
  pressao_dianteiro_psi: 32.6,
  pressao_traseiro_psi: 36.2,
}

function makeRoutine(overrides: Partial<VehicleRoutineRecord> = {}): VehicleRoutineRecord {
  return {
    id: overrides.id ?? 'r1',
    user_id: 'u1',
    veiculo_id: 'v1',
    codigo: overrides.codigo ?? 'calibragem_pneus',
    titulo: overrides.titulo ?? 'Calibrar Pneus',
    descricao: null,
    intervalo_dias: overrides.intervalo_dias ?? 15,
    intervalo_recomendado_dias: 15,
    dica_recomendacao: null,
    ultima_verificacao_em: overrides.ultima_verificacao_em ?? '2026-12-01',
    notificar_push: overrides.notificar_push ?? true,
    ativo: overrides.ativo ?? true,
    ordem: 1,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  }
}

function makePlan(overrides: Partial<MaintenancePlanRecord> = {}): MaintenancePlanRecord {
  return {
    id: overrides.id ?? 'p1',
    user_id: 'u1',
    veiculo_id: 'v1',
    nome: overrides.nome ?? 'Óleo do Motor',
    categoria: 'motor',
    tipo_regra: 'odometro_real',
    primeiro_marco_km: null,
    intervalo_km: overrides.intervalo_km ?? 5000,
    tolerancia_primeiro_km: 100,
    tolerancia_km: 250,
    primeiro_prazo_meses: null,
    tolerancia_primeiro_dias: 9,
    intervalo_meses: null,
    tolerancia_dias: 15,
    severo_reduz_metade: false,
    especificacao: null,
    ativo: true,
    ordem: 1,
    created_at: '2026-09-01T10:00:00Z',
    updated_at: '2026-09-01T10:00:00Z',
  }
}

function makeComp(overrides: Partial<VehicleComponentRecord> = {}): VehicleComponentRecord {
  return {
    id: overrides.id ?? 'c1',
    user_id: 'u1',
    veiculo_id: 'v1',
    tipo_componente: overrides.tipo_componente ?? 'bateria',
    posicao: 'unico',
    status: 'ativo',
    marca: 'Yuasa',
    modelo: null,
    especificacao: null,
    dot_codigo: null,
    data_instalacao: '2026-09-01',
    odo_instalacao: 0,
    vida_util_km: null,
    vida_util_meses: 24,
    garantia_meses: 12,
    sulco_atual_mm: null,
    severo_reduz_metade: false,
    valor_pago: 450,
    data_remocao: null,
    odo_remocao: null,
    motivo_troca: null,
    observacoes: null,
    created_at: '2026-09-01T10:00:00Z',
    updated_at: '2026-09-01T10:00:00Z',
  }
}

function makeDoc(overrides: Partial<VehicleDocumentRecord> = {}): VehicleDocumentRecord {
  return {
    id: overrides.id ?? 'd1',
    user_id: 'u1',
    veiculo_id: 'v1',
    tipo: 'seguro',
    titulo: 'Seguro Total',
    entidade: 'Suhai',
    numero_documento: null,
    telefone_emergencia: null,
    data_inicio: '2026-01-01',
    data_vencimento: overrides.data_vencimento ?? '2026-12-25',
    valor: 1500,
    observacoes: null,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-01T10:00:00Z',
  }
}

describe('buildVehicleAlertCandidates', () => {
  it('gera notificações separadas por item com pressão a frio e antecedência customizada', () => {
    const todayIso = '2026-12-16'
    const routines = evaluateAllVehicleRoutines(
      [
        makeRoutine({ id: 'r-cal', codigo: 'calibragem_pneus', titulo: 'Calibrar Pneus', ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
        makeRoutine({ id: 'r-agua', codigo: 'agua_arrefecimento', titulo: 'Verificar Água', ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
      ],
      todayIso,
    )
    const plans = evaluateAllMaintenancePlans([makePlan({ intervalo_km: 5000 })], vehicle, [], 4300, todayIso)
    const comps = [evaluateVehicleComponent(makeComp(), vehicle, 4300, { todayIso, latestBatteryVolts: 11.7 })]
    const docs = [evaluateVehicleDocument(makeDoc({ data_vencimento: '2026-12-25' }), todayIso)]

    const candidates = buildVehicleAlertCandidates({
      vehicle,
      evaluatedRoutines: routines,
      evaluatedPlans: plans,
      evaluatedComponents: comps,
      evaluatedDocuments: docs,
      preferences: {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        antecedencia_km: 800,
        antecedencia_docs_dias: 15,
      },
      todayIso,
    })

    expect(candidates).toHaveLength(5)
    expect(candidates[0]?.title).toContain('Calibrar Pneus')
    expect(candidates[0]?.message).toContain('32,6 / 36,2 psi')
    expect(candidates[1]?.title).toContain('Verificar Água')
    expect(candidates[2]?.category).toBe('manutencao_planos')
    expect(candidates[2]?.message).toContain('700 km')
    expect(candidates[3]?.title).toContain('Bateria')
    expect(candidates[4]?.category).toBe('documentos_vencimentos')
  })

  it('aplica cooldown de 3 dias em rotinas atrasadas e respeita categorias desligadas', () => {
    const routinesD0 = evaluateAllVehicleRoutines(
      [makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 })],
      '2026-12-16',
    )
    const routinesD2 = evaluateAllVehicleRoutines(
      [makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 })],
      '2026-12-18',
    )
    const routinesD3 = evaluateAllVehicleRoutines(
      [makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 })],
      '2026-12-19',
    )

    const c0 = buildVehicleAlertCandidates({
      vehicle,
      evaluatedRoutines: routinesD0,
      evaluatedPlans: [],
      evaluatedComponents: [],
      evaluatedDocuments: [],
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      todayIso: '2026-12-16',
    })
    const c2 = buildVehicleAlertCandidates({
      vehicle,
      evaluatedRoutines: routinesD2,
      evaluatedPlans: [],
      evaluatedComponents: [],
      evaluatedDocuments: [],
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      todayIso: '2026-12-18',
    })
    const c3 = buildVehicleAlertCandidates({
      vehicle,
      evaluatedRoutines: routinesD3,
      evaluatedPlans: [],
      evaluatedComponents: [],
      evaluatedDocuments: [],
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      todayIso: '2026-12-19',
    })

    expect(c0[0]?.dedupeKey).toBe('routine:r1:2026-12-01:r0')
    expect(c2[0]?.dedupeKey).toBe('routine:r1:2026-12-01:r0')
    expect(c3[0]?.dedupeKey).toBe('routine:r1:2026-12-01:r1')

    const muted = buildVehicleAlertCandidates({
      vehicle,
      evaluatedRoutines: routinesD0,
      evaluatedPlans: [],
      evaluatedComponents: [],
      evaluatedDocuments: [],
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, rotinas_periodicas: false },
      todayIso: '2026-12-16',
    })
    expect(muted).toHaveLength(0)
  })
})

describe('isUserPreferredHourNow', () => {
  it('verifica corretamente o horário preferido no fuso America/Sao_Paulo', () => {
    // 11:00 UTC === 08:00 America/Sao_Paulo
    const sampleDate = new Date('2026-12-14T11:05:00Z')
    expect(isUserPreferredHourNow(8, 'America/Sao_Paulo', sampleDate)).toBe(true)
    expect(isUserPreferredHourNow(9, 'America/Sao_Paulo', sampleDate)).toBe(false)
  })
})

describe('buildProExpirationAlertCandidate', () => {
  it('gera aviso 5 dias antes e até 3 dias após expirar, silenciando fora da janela', () => {
    expect(
      buildProExpirationAlertCandidate({
        userId: 'u1',
        proAteIso: '2026-12-30T12:00:00Z',
        todayIso: '2026-12-20',
      }),
    ).toBeNull()

    const expiring = buildProExpirationAlertCandidate({
      userId: 'u1',
      proAteIso: '2026-12-25T12:00:00Z',
      todayIso: '2026-12-20',
    })
    expect(expiring?.dedupeKey).toBe('pro_expiring:u1:2026-12-25')
    expect(expiring?.title).toContain('5 dias')
    expect(expiring?.url).toBe('/apoiar')

    const expired = buildProExpirationAlertCandidate({
      userId: 'u1',
      proAteIso: '2026-12-25T12:00:00Z',
      todayIso: '2026-12-26',
    })
    expect(expired?.dedupeKey).toBe('pro_expired:u1:2026-12-25')
    expect(expired?.url).toBe('/apoiar')

    expect(
      buildProExpirationAlertCandidate({
        userId: 'u1',
        proAteIso: '2026-12-25T12:00:00Z',
        todayIso: '2026-12-30',
      }),
    ).toBeNull()
  })
})

describe('buildTripReminderAlertCandidates', () => {
  const sampleTrips = [
    {
      id: 't-tomorrow',
      titulo: 'Serra do Rio do Rastro',
      origem: 'Campo Grande',
      destino: 'Florianópolis',
      status: 'planejada',
      data_prevista_inicio: '2027-01-10',
    },
    {
      id: 't-today',
      titulo: 'Bate-volta Bonito',
      origem: 'Campo Grande',
      destino: 'Bonito',
      status: 'planejada',
      data_prevista_inicio: '2027-01-09',
    },
    {
      id: 't-far',
      titulo: 'Expedição Chile',
      origem: 'Campo Grande',
      destino: 'Atacama',
      status: 'planejada',
      data_prevista_inicio: '2027-02-01',
    },
    {
      id: 't-done',
      titulo: 'Viagem Antiga',
      origem: 'A',
      destino: 'B',
      status: 'concluida',
      data_prevista_inicio: '2027-01-10',
    },
  ]

  it('gera lembrete na véspera (com status do checklist) e no dia da saída, respeitando preferência', () => {
    const alerts = buildTripReminderAlertCandidates({
      vehicle,
      trips: sampleTrips,
      pendingChecklistByTripId: { 't-tomorrow': 3 },
      preferences: DEFAULT_NOTIFICATION_PREFERENCES,
      todayIso: '2027-01-09',
    })

    expect(alerts).toHaveLength(2)

    const tomorrow = alerts.find((a) => a.dedupeKey === 'trip:t-tomorrow:2027-01-10:d1')
    expect(tomorrow?.category).toBe('viagens_lembretes')
    expect(tomorrow?.title).toContain('Viagem amanhã: Serra do Rio do Rastro')
    expect(tomorrow?.message).toContain('3 item(ns) no checklist')
    expect(tomorrow?.url).toBe('/viagem?id=t-tomorrow')

    const today = alerts.find((a) => a.dedupeKey === 'trip:t-today:2027-01-09:d0')
    expect(today?.title).toContain('Hoje é dia de estrada: Bate-volta Bonito')
    expect(today?.url).toBe('/viagem?id=t-today')

    const muted = buildTripReminderAlertCandidates({
      vehicle,
      trips: sampleTrips,
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, viagens_lembretes: false },
      todayIso: '2027-01-09',
    })
    expect(muted).toHaveLength(0)
  })
})

