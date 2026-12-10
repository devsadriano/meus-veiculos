import { describe, expect, it } from 'vitest'
import { evaluateAllMaintenancePlans, type MaintenancePlanRecord } from '../app/utils/maintenanceCalculations'
import {
  buildUnifiedGarageAlerts,
  computeRetiredComponentStats,
  evaluateVehicleComponent,
  evaluateVehicleDocument,
  parseTireDotToIsoDate,
  type VehicleComponentRecord,
  type VehicleDocumentRecord,
} from '../app/utils/vehicleLifecycle'

function makeComp(overrides: Partial<VehicleComponentRecord> = {}): VehicleComponentRecord {
  return {
    id: overrides.id ?? 'c1',
    user_id: 'u1',
    veiculo_id: 'v1',
    tipo_componente: overrides.tipo_componente ?? 'pneu',
    posicao: overrides.posicao ?? 'traseiro',
    status: overrides.status ?? 'ativo',
    marca: overrides.marca ?? 'Michelin',
    modelo: overrides.modelo !== undefined ? overrides.modelo : 'Anakee Adventure',
    especificacao: overrides.especificacao !== undefined ? overrides.especificacao : '150/70 R17',
    dot_codigo: overrides.dot_codigo !== undefined ? overrides.dot_codigo : '1026',
    data_instalacao: overrides.data_instalacao ?? '2026-08-30',
    odo_instalacao: overrides.odo_instalacao ?? 0,
    vida_util_km: overrides.vida_util_km !== undefined ? overrides.vida_util_km : 12000,
    vida_util_meses: overrides.vida_util_meses !== undefined ? overrides.vida_util_meses : 60,
    garantia_meses: overrides.garantia_meses !== undefined ? overrides.garantia_meses : null,
    sulco_atual_mm: overrides.sulco_atual_mm !== undefined ? overrides.sulco_atual_mm : null,
    severo_reduz_metade: overrides.severo_reduz_metade ?? false,
    valor_pago: overrides.valor_pago ?? 1200,
    data_remocao: overrides.data_remocao ?? null,
    odo_remocao: overrides.odo_remocao ?? null,
    motivo_troca: overrides.motivo_troca ?? null,
    observacoes: overrides.observacoes ?? null,
    created_at: '2026-08-30T10:00:00Z',
    updated_at: '2026-08-30T10:00:00Z',
  }
}

function makeDoc(overrides: Partial<VehicleDocumentRecord> = {}): VehicleDocumentRecord {
  return {
    id: overrides.id ?? 'd1',
    user_id: 'u1',
    veiculo_id: 'v1',
    tipo: overrides.tipo ?? 'seguro',
    titulo: overrides.titulo ?? 'Seguro Total',
    entidade: overrides.entidade ?? 'Suhai',
    numero_documento: overrides.numero_documento ?? 'AP-1234',
    telefone_emergencia: overrides.telefone_emergencia ?? '0800 727 0800',
    data_inicio: overrides.data_inicio ?? '2026-09-01',
    data_vencimento: overrides.data_vencimento !== undefined ? overrides.data_vencimento : '2027-09-01',
    valor: overrides.valor ?? 1800,
    observacoes: null,
    created_at: '2026-09-01T10:00:00Z',
    updated_at: '2026-09-01T10:00:00Z',
  }
}

describe('parseTireDotToIsoDate', () => {
  it('converte DOT WWYY válido e rejeita formatos inválidos', () => {
    expect(parseTireDotToIsoDate('0125')).toBe('2025-01-01')
    expect(parseTireDotToIsoDate('2426')).toBe('2026-06-11')
    expect(parseTireDotToIsoDate('24/26')).toBe('2026-06-11')
    expect(parseTireDotToIsoDate('9926')).toBeNull()
    expect(parseTireDotToIsoDate('123')).toBeNull()
    expect(parseTireDotToIsoDate(null)).toBeNull()
  })
})

describe('evaluateVehicleComponent', () => {
  it('avalia pneu por km, modo uso severo, validade de 5 anos pelo DOT e limite TWI', () => {
    const tire = makeComp({
      dot_codigo: '0122',
      data_instalacao: '2026-08-30',
      odo_instalacao: 0,
      vida_util_km: 12000,
      vida_util_meses: 60,
      severo_reduz_metade: true,
    })

    const normal = evaluateVehicleComponent(tire, { modo_uso_severo: false }, 4500, {
      todayIso: '2026-12-10',
    })
    expect(normal.status).toBe('atencao')
    expect(normal.dotFabricacaoIso).toBe('2022-01-01')
    expect(normal.dataValidadeIso).toBe('2027-01-01')
    expect(normal.kmRodados).toBe(4500)
    expect(normal.kmRestantes).toBe(7500)

    const severe = evaluateVehicleComponent(tire, { modo_uso_severo: true }, 6200, {
      todayIso: '2026-12-10',
    })
    expect(severe.effectiveVidaUtilKm).toBe(6000)
    expect(severe.status).toBe('vencido')

    const twiAtencao = evaluateVehicleComponent(
      makeComp({ dot_codigo: '1026', sulco_atual_mm: 1.8 }),
      { modo_uso_severo: false },
      5000,
      { todayIso: '2026-12-10' },
    )
    expect(twiAtencao.status).toBe('atencao')

    const twiVencido = evaluateVehicleComponent(
      makeComp({ dot_codigo: '1026', sulco_atual_mm: 1.5 }),
      { modo_uso_severo: false },
      5000,
      { todayIso: '2026-12-10' },
    )
    expect(twiVencido.status).toBe('vencido')
  })

  it('avalia bateria com garantia e alerta tensão baixa lida no OCR', () => {
    const bat = makeComp({
      tipo_componente: 'bateria',
      posicao: 'unico',
      marca: 'Moura',
      modelo: 'MA9-E',
      dot_codigo: null,
      vida_util_km: null,
      vida_util_meses: 36,
      garantia_meses: 12,
      data_instalacao: '2026-08-30',
      odo_instalacao: 0,
    })

    const ok = evaluateVehicleComponent(bat, { modo_uso_severo: false }, 1901, {
      todayIso: '2026-12-10',
      latestBatteryVolts: 13.7,
    })
    expect(ok.status).toBe('em_dia')
    expect(ok.emGarantia).toBe(true)
    expect(ok.garantiaAteIso).toBe('2027-08-30')

    const low = evaluateVehicleComponent(bat, { modo_uso_severo: false }, 1901, {
      todayIso: '2026-12-10',
      latestBatteryVolts: 11.7,
    })
    expect(low.status).toBe('atencao')
    expect(low.reason).toContain('11,7V')
  })
})

describe('computeRetiredComponentStats, evaluateVehicleDocument e alertas unificados', () => {
  it('calcula durabilidade real em km, meses e R$/km ao encerrar componente', () => {
    const retired = makeComp({
      status: 'substituido',
      data_instalacao: '2026-01-01',
      odo_instalacao: 1000,
      data_remocao: '2026-07-02',
      odo_remocao: 11000,
      valor_pago: 1000,
    })

    const stats = computeRetiredComponentStats(retired)
    expect(stats.kmDuracao).toBe(10000)
    expect(stats.mesesDuracao).toBeCloseTo(6.0, 0)
    expect(stats.custoPorKm).toBe(0.1)
  })

  it('consolida alertas de plano, pneus e documentos ordenados por gravidade', () => {
    const plan: MaintenancePlanRecord = {
      id: 'p1',
      user_id: 'u1',
      veiculo_id: 'v1',
      nome: 'Revisão 5.000 km',
      categoria: 'revisao',
      tipo_regra: 'marco_fixo',
      primeiro_marco_km: null,
      intervalo_km: 5000,
      tolerancia_primeiro_km: 100,
      tolerancia_km: 500,
      primeiro_prazo_meses: null,
      tolerancia_primeiro_dias: 9,
      intervalo_meses: 6,
      tolerancia_dias: 18,
      severo_reduz_metade: false,
      especificacao: null,
      ativo: true,
      ordem: 1,
      created_at: '2026-08-30T10:00:00Z',
      updated_at: '2026-08-30T10:00:00Z',
    }
    const evaluatedPlans = evaluateAllMaintenancePlans(
      [plan],
      {
        tipo: 'moto',
        marca: 'CFMOTO',
        modelo: '700MT',
        apelido: 'IBEX 700',
        data_entrega: '2026-08-30',
        data_emissao_nf: null,
        modo_uso_severo: false,
      },
      [],
      2000,
      '2026-12-10',
    )

    const evalTire = evaluateVehicleComponent(
      makeComp({ id: 't1', sulco_atual_mm: 1.4 }),
      { modo_uso_severo: false },
      2000,
      { todayIso: '2026-12-10' },
    )
    const evalDoc = evaluateVehicleDocument(
      makeDoc({ id: 'd1', data_vencimento: '2026-12-25' }),
      '2026-12-10',
    )

    expect(evalDoc.status).toBe('atencao')

    const unified = buildUnifiedGarageAlerts(evaluatedPlans, [evalTire], [evalDoc])
    expect(unified[0]!.source).toBe('pneu')
    expect(unified[0]!.status).toBe('vencido')
    expect(unified[1]!.source).toBe('documento')
    expect(unified[1]!.status).toBe('atencao')
    expect(unified[2]!.source).toBe('plano')
    expect(unified[2]!.status).toBe('em_dia')
  })
})

