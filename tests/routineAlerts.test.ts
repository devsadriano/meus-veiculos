import { describe, expect, it } from 'vitest'
import {
  evaluateAllVehicleRoutines,
  evaluateRoutineIntervalAdvisory,
  evaluateVehicleRoutine,
  getDefaultRoutinePresets,
  type VehicleRoutineRecord,
} from '../app/utils/routineAlerts'

function makeRoutine(overrides: Partial<VehicleRoutineRecord> = {}): VehicleRoutineRecord {
  return {
    id: overrides.id ?? 'r1',
    user_id: 'u1',
    veiculo_id: 'v1',
    codigo: overrides.codigo ?? 'calibragem_pneus',
    titulo: overrides.titulo ?? 'Calibrar Pneus',
    descricao: overrides.descricao !== undefined ? overrides.descricao : 'Conferir a frio',
    intervalo_dias: overrides.intervalo_dias ?? 15,
    intervalo_recomendado_dias:
      overrides.intervalo_recomendado_dias !== undefined
        ? overrides.intervalo_recomendado_dias
        : 15,
    dica_recomendacao: overrides.dica_recomendacao ?? 'Recomendado a cada 15 dias',
    ultima_verificacao_em: overrides.ultima_verificacao_em ?? '2026-12-01',
    notificar_push: overrides.notificar_push ?? true,
    ativo: overrides.ativo ?? true,
    ordem: overrides.ordem ?? 1,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  }
}

describe('getDefaultRoutinePresets', () => {
  it('gera presets de moto incluindo pressão a frio e corrente', () => {
    const presets = getDefaultRoutinePresets({
      tipo: 'moto',
      marca: 'CFMOTO',
      modelo: 'IBEX 700',
      apelido: 'IBEX 700',
      pressao_dianteiro_psi: 32.6,
      pressao_traseiro_psi: 36.2,
    })

    expect(presets.map((p) => p.codigo)).toEqual([
      'calibragem_pneus',
      'corrente',
      'agua_arrefecimento',
      'nivel_oleo',
    ])
    expect(presets[0]?.descricao).toContain('32,6 / 36,2 psi')
    expect(presets[0]?.intervalo_dias).toBe(15)
    expect(presets[2]?.intervalo_dias).toBe(15)
  })

  it('gera presets de carro sem corrente', () => {
    const presets = getDefaultRoutinePresets({
      tipo: 'carro',
      marca: 'Toyota',
      modelo: 'Corolla',
      apelido: 'Corolla',
    })

    expect(presets.map((p) => p.codigo)).toEqual([
      'calibragem_pneus',
      'agua_arrefecimento',
      'nivel_oleo',
    ])
  })
})

describe('evaluateVehicleRoutine', () => {
  it('retorna em_dia quando faltam mais de 3 dias', () => {
    const res = evaluateVehicleRoutine(
      makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
      '2026-12-10',
    )
    expect(res.status).toBe('em_dia')
    expect(res.diasRestantes).toBe(6)
    expect(res.proximaDataIso).toBe('2026-12-16')
  })

  it('retorna atencao quando falta dentro da janela de proximidade', () => {
    const res = evaluateVehicleRoutine(
      makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
      '2026-12-14',
    )
    expect(res.status).toBe('atencao')
    expect(res.statusLabel).toBe('Em breve')
    expect(res.diasRestantes).toBe(2)
  })

  it('retorna vencido (Hoje) exatamente no vencimento e (Atrasado) depois', () => {
    const dueToday = evaluateVehicleRoutine(
      makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
      '2026-12-16',
    )
    expect(dueToday.status).toBe('vencido')
    expect(dueToday.statusLabel).toBe('Hoje')
    expect(dueToday.diasRestantes).toBe(0)

    const overdue = evaluateVehicleRoutine(
      makeRoutine({ ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
      '2026-12-19',
    )
    expect(overdue.status).toBe('vencido')
    expect(overdue.statusLabel).toBe('Atrasado')
    expect(overdue.diasRestantes).toBe(-3)
  })

  it('ordena rotinas ativas por prioridade (vencido -> atencao -> em_dia)', () => {
    const list = evaluateAllVehicleRoutines(
      [
        makeRoutine({ id: 'ok', ultima_verificacao_em: '2026-12-10', intervalo_dias: 15 }),
        makeRoutine({ id: 'inactive', ativo: false, ultima_verificacao_em: '2026-11-01' }),
        makeRoutine({ id: 'late', ultima_verificacao_em: '2026-12-01', intervalo_dias: 15 }),
        makeRoutine({ id: 'soon', ultima_verificacao_em: '2026-12-04', intervalo_dias: 15 }),
      ],
      '2026-12-17',
    )

    expect(list.map((i) => i.routine.id)).toEqual(['late', 'soon', 'ok'])
  })
})

describe('evaluateRoutineIntervalAdvisory', () => {
  it('exibe aviso amigável quando o cliente escolhe intervalo > 1.5x o recomendado', () => {
    expect(evaluateRoutineIntervalAdvisory(15, 15).level).toBe('ok')
    expect(evaluateRoutineIntervalAdvisory(20, 15).level).toBe('ok')

    const high = evaluateRoutineIntervalAdvisory(30, 15)
    expect(high.level).toBe('acima')
    expect(high.message).toContain('30 dias')
    expect(high.message).toContain('15 dias')
  })
})

