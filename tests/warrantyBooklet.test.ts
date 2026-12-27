import { describe, expect, it } from 'vitest'
import {
  buildWarrantyBookletSlots,
  evaluateWarrantyCoverage,
  isCfmotoVehicle,
} from '../app/utils/warrantyBooklet'
import type {
  MaintenancePlanRecord,
  MaintenanceRecord,
  MaintenanceVehicleContext,
} from '../app/utils/maintenanceCalculations'

const cfmotoVehicle: MaintenanceVehicleContext = {
  tipo: 'moto',
  marca: 'CFMOTO',
  modelo: '700MT ADV',
  apelido: 'IBEX 700',
  data_entrega: '2026-08-30',
  data_emissao_nf: '2026-08-28',
  modo_uso_severo: false,
}

const fixedPlan: MaintenancePlanRecord = {
  id: 'p-cfmoto',
  user_id: 'u1',
  veiculo_id: 'v1',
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
  especificacao: null,
  ativo: true,
  ordem: 1,
  created_at: '2026-08-30T10:00:00Z',
  updated_at: '2026-08-30T10:00:00Z',
}

describe('warrantyBooklet', () => {
  it('identifica veículos CFMOTO corretamente', () => {
    expect(isCfmotoVehicle(cfmotoVehicle)).toBe(true)
    expect(
      isCfmotoVehicle({ marca: 'Honda', modelo: 'CB 500X', apelido: 'CB' }),
    ).toBe(false)
  })

  it('calcula cobertura de 36 meses, bateria 180 dias e janela de ativação 1–5 semanas', () => {
    const cov = evaluateWarrantyCoverage(cfmotoVehicle, '2026-09-10')
    expect(cov.baseDateIso).toBe('2026-08-28')
    expect(cov.vehicleEndIso).toBe('2029-08-28')
    expect(cov.vehicleExpired).toBe(false)
    expect(cov.batteryEndIso).toBe('2027-02-24')
    expect(cov.batteryExpired).toBe(false)
    expect(cov.activationStartIso).toBe('2026-09-04')
    expect(cov.activationEndIso).toBe('2026-10-02')
    expect(cov.activationWindowStatus).toBe('aberta')

    const noDate = evaluateWarrantyCoverage({ data_emissao_nf: null, data_entrega: null })
    expect(noDate.vehicleEndIso).toBeNull()
    expect(noDate.activationWindowStatus).toBe('sem_data')
  })

  it('gera os 18 slots oficiais CFMOTO (0 km Entrega até 80.000 km) com pacotes A, B, C e extra 40k', () => {
    const slots = buildWarrantyBookletSlots(cfmotoVehicle, fixedPlan, [])
    expect(slots).toHaveLength(18)
    expect(slots[0]?.label).toBe('0 km (Entrega)')
    expect(slots[0]?.pkg).toBe('entrega')
    expect(slots[1]?.marcoKm).toBe(1000)
    expect(slots[1]?.pkg).toBe('A')
    expect(slots[1]?.toleranciaKm).toBe(100)
    expect(slots[2]?.marcoKm).toBe(5000)
    expect(slots[2]?.pkg).toBe('A')
    expect(slots[3]?.marcoKm).toBe(10000)
    expect(slots[3]?.pkg).toBe('B')
    expect(slots[3]?.itemsPrevistos.some(i => i.includes('Vela'))).toBe(true)
    expect(slots[5]?.marcoKm).toBe(20000)
    expect(slots[5]?.pkg).toBe('C')
    expect(slots[5]?.itemsPrevistos.some(i => i.includes('amortecedores'))).toBe(true)
    expect(slots[9]?.marcoKm).toBe(40000)
    expect(slots[9]?.pkg).toBe('C')
    expect(slots[9]?.itemsPrevistos.some(i => i.includes('Tampa de Válvulas'))).toBe(true)
    expect(slots[17]?.marcoKm).toBe(80000)
    expect(slots[17]?.prazoMeses).toBe(96)
  })

  it('associa a 1ª revisão em 952 km (tolerância ±100 km) e marca a 2ª (5.000 km) como próxima', () => {
    const rev1: MaintenanceRecord = {
      id: 'm1',
      user_id: 'u1',
      veiculo_id: 'v1',
      plano_id: 'p-cfmoto',
      titulo: '1ª Revisão',
      tipo: 'revisao_garantia',
      categoria: 'revisao',
      marco_km: null,
      numero_os: '226',
      data_realizacao: '2026-10-19',
      odo_km: 952,
      valor_total: 420,
      oficina_nome: 'Virage CFMOTO',
      garantia_carimbada: true,
      observacoes: null,
      comprovante_url: null,
      created_at: '2026-10-19T12:00:00Z',
      updated_at: '2026-10-19T12:00:00Z',
    }

    const slots = buildWarrantyBookletSlots(cfmotoVehicle, fixedPlan, [rev1])
    expect(slots[1]?.status).toBe('concluida')
    expect(slots[1]?.execution?.numero_os).toBe('226')
    expect(slots[2]?.status).toBe('proxima')
    expect(slots[3]?.status).toBe('futura')
  })

  it('gera slots genéricos para outras marcas com plano fixo', () => {
    const otherPlan: MaintenancePlanRecord = {
      ...fixedPlan,
      primeiro_marco_km: 10000,
      intervalo_km: 10000,
      primeiro_prazo_meses: 12,
      intervalo_meses: 12,
    }
    const slots = buildWarrantyBookletSlots(
      { marca: 'Toyota', modelo: 'Corolla', apelido: 'Corolla' },
      otherPlan,
      [],
    )
    expect(slots).toHaveLength(9)
    expect(slots[1]?.marcoKm).toBe(10000)
    expect(slots[2]?.marcoKm).toBe(20000)
  })
})

