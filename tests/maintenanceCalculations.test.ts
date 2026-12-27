import { describe, expect, it } from 'vitest'
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
  evaluateMaintenancePlan,
  getDefaultMaintenancePresets,
  summarizeMaintenance,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
  type MaintenanceVehicleContext,
} from '../app/utils/maintenanceCalculations'

function makeVehicle(overrides: Partial<MaintenanceVehicleContext> = {}): MaintenanceVehicleContext {
  return {
    tipo: 'moto',
    marca: 'CFMOTO',
    modelo: '700MT ADV',
    apelido: 'IBEX 700',
    data_entrega: '2026-08-30',
    data_emissao_nf: null,
    modo_uso_severo: false,
    ...overrides,
  }
}

function makePlan(overrides: Partial<MaintenancePlanRecord> = {}): MaintenancePlanRecord {
  return {
    id: overrides.id ?? 'p1',
    user_id: 'u1',
    veiculo_id: 'v1',
    nome: overrides.nome ?? 'Revisão Garantia CFMOTO',
    categoria: overrides.categoria ?? 'revisao',
    tipo_regra: overrides.tipo_regra ?? 'marco_fixo',
    primeiro_marco_km: overrides.primeiro_marco_km !== undefined ? overrides.primeiro_marco_km : 1000,
    intervalo_km: overrides.intervalo_km !== undefined ? overrides.intervalo_km : 5000,
    tolerancia_primeiro_km: overrides.tolerancia_primeiro_km ?? 100,
    tolerancia_km: overrides.tolerancia_km ?? 500,
    primeiro_prazo_meses:
      overrides.primeiro_prazo_meses !== undefined ? overrides.primeiro_prazo_meses : 3,
    tolerancia_primeiro_dias: overrides.tolerancia_primeiro_dias ?? 9,
    intervalo_meses: overrides.intervalo_meses !== undefined ? overrides.intervalo_meses : 6,
    tolerancia_dias: overrides.tolerancia_dias ?? 18,
    severo_reduz_metade: overrides.severo_reduz_metade ?? false,
    especificacao: overrides.especificacao ?? null,
    ativo: overrides.ativo ?? true,
    ordem: overrides.ordem ?? 1,
    created_at: '2026-08-30T10:00:00Z',
    updated_at: '2026-08-30T10:00:00Z',
  }
}

function makeMaint(overrides: Partial<MaintenanceRecord> = {}): MaintenanceRecord {
  return {
    id: overrides.id ?? 'm1',
    user_id: 'u1',
    veiculo_id: 'v1',
    plano_id: overrides.plano_id !== undefined ? overrides.plano_id : 'p1',
    titulo: overrides.titulo ?? 'Revisão 1.000 km',
    tipo: overrides.tipo ?? 'revisao_garantia',
    categoria: overrides.categoria ?? 'revisao',
    marco_km: overrides.marco_km !== undefined ? overrides.marco_km : 1000,
    numero_os: overrides.numero_os !== undefined ? overrides.numero_os : null,
    data_realizacao: overrides.data_realizacao ?? '2026-10-20',
    odo_km: overrides.odo_km ?? 1020,
    valor_total: overrides.valor_total ?? 420,
    oficina_nome: 'CFMOTO Concessionária',
    garantia_carimbada: true,
    observacoes: null,
    comprovante_url: null,
    created_at: '2026-10-20T15:00:00Z',
    updated_at: '2026-10-20T15:00:00Z',
  }
}

describe('computeCurrentVehicleOdometer e datas UTC', () => {
  it('calcula GREATEST entre abastecimentos e manutenções ignorando nulos', () => {
    expect(computeCurrentVehicleOdometer([0, 1901, null], [1020, 2150])).toBe(2150)
    expect(computeCurrentVehicleOdometer([2500], [1020])).toBe(2500)
    expect(computeCurrentVehicleOdometer([null], [])).toBeNull()
  })

  it('soma meses e dias respeitando final de mês sem desvio de fuso', () => {
    expect(addMonthsToIsoDate('2026-08-30', 3)).toBe('2026-11-30')
    expect(addMonthsToIsoDate('2026-01-31', 1)).toBe('2026-02-28')
    expect(addDaysToIsoDate('2026-11-30', 9)).toBe('2026-12-09')
    expect(addDaysToIsoDate('2026-11-30', -9)).toBe('2026-11-21')
  })
})

describe('evaluateMaintenancePlan - Marco Fixo de Garantia', () => {
  it('avalia 1ª revisão (1.000 km ±100 / 3 meses ±9d) nos estados em_dia, atencao e vencido', () => {
    const plan = makePlan()
    const vehicle = makeVehicle({ data_entrega: '2026-08-30' })

    const ok = evaluateMaintenancePlan(plan, vehicle, [], 500, '2026-10-01')
    expect(ok.status).toBe('em_dia')
    expect(ok.nextMarcoKm).toBe(1000)
    expect(ok.janelaKmMin).toBe(900)
    expect(ok.janelaKmMax).toBe(1100)
    expect(ok.proximaDataIso).toBe('2026-11-30')
    expect(ok.janelaDataMinIso).toBe('2026-11-21')
    expect(ok.janelaDataMaxIso).toBe('2026-12-09')

    const attention = evaluateMaintenancePlan(plan, vehicle, [], 920, '2026-10-15')
    expect(attention.status).toBe('atencao')

    const overdueByKm = evaluateMaintenancePlan(plan, vehicle, [], 1150, '2026-10-15')
    expect(overdueByKm.status).toBe('vencido')

    const overdueByDate = evaluateMaintenancePlan(plan, vehicle, [], 600, '2026-12-10')
    expect(overdueByDate.status).toBe('vencido')
  })

  it('calcula revisão subsequente a cada 5.000 km ±500 e 6 meses ±18 dias a partir da última revisão', () => {
    const plan = makePlan()
    const vehicle = makeVehicle({ data_entrega: '2026-08-30' })
    const rev1k = makeMaint({
      id: 'm1',
      marco_km: 1000,
      odo_km: 1020,
      data_realizacao: '2026-10-20',
    })

    const next = evaluateMaintenancePlan(plan, vehicle, [rev1k], 1901, '2026-12-10')
    expect(next.nextMarcoKm).toBe(5000)
    expect(next.janelaKmMin).toBe(4500)
    expect(next.janelaKmMax).toBe(5500)
    expect(next.kmRestantes).toBe(3099)
    expect(next.proximaDataIso).toBe('2027-04-20')
    expect(next.janelaDataMinIso).toBe('2027-04-02')
    expect(next.janelaDataMaxIso).toBe('2027-05-08')
    expect(next.status).toBe('em_dia')

    const rev5k = makeMaint({
      id: 'm2',
      marco_km: 5000,
      odo_km: 4850,
      data_realizacao: '2027-01-18',
    })
    const after5k = evaluateMaintenancePlan(plan, vehicle, [rev1k, rev5k], 5200, '2027-02-01')
    expect(after5k.nextMarcoKm).toBe(10000)
    expect(after5k.proximaDataIso).toBe('2027-07-18')
    expect(after5k.status).toBe('em_dia')
  })
})

describe('evaluateMaintenancePlan - Odômetro Real e Uso Severo', () => {
  it('calcula odo_ultima_troca + intervalo_km e reduz 50% com modo_uso_severo ativo', () => {
    const oilPlan = makePlan({
      id: 'p-oil',
      nome: 'Óleo do Motor ▲',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: 5000,
      intervalo_meses: 6,
      severo_reduz_metade: true,
    })

    const oilChange = makeMaint({
      id: 'm-oil',
      plano_id: 'p-oil',
      tipo: 'preventiva',
      marco_km: null,
      odo_km: 1020,
      data_realizacao: '2026-10-20',
      valor_total: 260,
    })

    const normalVehicle = makeVehicle({ modo_uso_severo: false })
    const normalEval = evaluateMaintenancePlan(oilPlan, normalVehicle, [oilChange], 3600, '2026-12-10')
    expect(normalEval.reducaoSeveraAtiva).toBe(false)
    expect(normalEval.effectiveIntervalKm).toBe(5000)
    expect(normalEval.nextMarcoKm).toBe(6020)
    expect(normalEval.proximaDataIso).toBe('2027-04-20')
    expect(normalEval.status).toBe('em_dia')

    const severeVehicle = makeVehicle({ modo_uso_severo: true })
    const severeEval = evaluateMaintenancePlan(oilPlan, severeVehicle, [oilChange], 3600, '2026-12-10')
    expect(severeEval.reducaoSeveraAtiva).toBe(true)
    expect(severeEval.effectiveIntervalKm).toBe(2500)
    expect(severeEval.nextMarcoKm).toBe(3520)
    expect(severeEval.proximaDataIso).toBe('2027-01-20')
    expect(severeEval.status).toBe('vencido')
  })
})

describe('evaluateAllMaintenancePlans, summarizeMaintenance e presets', () => {
  it('ordena por gravidade e consolida totais financeiros e presets da IBEX 700', () => {
    const vehicle = makeVehicle()
    const presets = getDefaultMaintenancePresets(vehicle)
    expect(presets.length).toBe(12)
    expect(presets[0]!.tipo_regra).toBe('marco_fixo')
    expect(presets[1]!.severo_reduz_metade).toBe(true)
    expect(presets.find((p) => p.nome.includes('Filtro de Ar'))?.intervalo_km).toBe(20000)
    expect(presets.find((p) => p.nome.includes('Fluido de Freio'))?.intervalo_km).toBe(20000)
    expect(presets.find((p) => p.nome.includes('Junta de Borracha'))?.intervalo_km).toBe(40000)

    const p1 = makePlan({ id: 'p1', nome: 'Garantia', tipo_regra: 'marco_fixo', ordem: 1 })
    const p2 = makePlan({
      id: 'p2',
      nome: 'Corrente',
      tipo_regra: 'odometro_real',
      primeiro_marco_km: null,
      intervalo_km: 1000,
      intervalo_meses: null,
      ordem: 2,
    })

    const maint = [makeMaint({ id: 'm1', plano_id: 'p1', odo_km: 1000, valor_total: 450 })]
    const evaluated = evaluateAllMaintenancePlans([p1, p2], vehicle, maint, 1901, '2026-12-10')
    expect(evaluated[0]!.plan.id).toBe('p2')
    expect(evaluated[0]!.status).toBe('vencido')
    expect(evaluated[1]!.plan.id).toBe('p1')
    expect(evaluated[1]!.status).toBe('em_dia')

    const summary = summarizeMaintenance(evaluated, maint, 1901)
    expect(summary.totalGasto).toBe(450)
    expect(summary.vencidos).toBe(1)
    expect(summary.emDia).toBe(1)
    expect(summary.totalAlertasAtivos).toBe(1)
  })
})

