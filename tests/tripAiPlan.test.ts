import { describe, expect, it } from 'vitest'
import { sanitizeAiHelpLevel, sanitizeAiTripPlan } from '../app/utils/tripAiPlan'

describe('sanitizeAiTripPlan', () => {
  it('sanitiza resposta válida completa e ordena paradas por dia', () => {
    const result = sanitizeAiTripPlan({
      titulo: '  Curitiba via Rota da Serpente  ',
      origem: 'Campo Grande, MS',
      destino: 'Curitiba, PR',
      data_prevista_inicio: '10/01/2027',
      data_prevista_fim: '2027-01-12T18:00:00Z',
      km_estimado: 1124.6,
      observacoes: 'Abastecer antes da serra.',
      paradas: [
        {
          dia_numero: 2,
          titulo: 'Rota da Serpente',
          tipo: 'ponto_turistico',
          data_prevista: '11/01/2027',
          horario_previsto: '08h30–10h00',
          km_previsto: 840,
          local_busca: 'Rota da Serpente, Capão Bonito, SP',
          observacoes: 'Trecho sinuoso.',
        },
        {
          dia_numero: 1,
          titulo: 'Saída de Campo Grande',
          tipo: 'saida',
          data_prevista: '2027-01-10',
          horario_previsto: '06:00',
          km_previsto: 0,
          local_busca: 'Campo Grande, MS',
          observacoes: null,
        },
        {
          dia_numero: 1,
          titulo: 'Posto Presidente Prudente',
          tipo: 'abastecimento',
          km_previsto: 450,
          local_busca: 'Presidente Prudente, SP',
          observacoes: 'Gasolina aditivada',
        },
      ],
      checklist: [
        { categoria: 'moto_veiculo', titulo: 'Calibrar pneus a frio' },
        { categoria: 'documentos', titulo: 'CNH e CRLV digital' },
      ],
    })

    expect(result.titulo).toBe('Curitiba via Rota da Serpente')
    expect(result.origem).toBe('Campo Grande, MS')
    expect(result.destino).toBe('Curitiba, PR')
    expect(result.data_prevista_inicio).toBe('2027-01-10')
    expect(result.data_prevista_fim).toBe('2027-01-12')
    expect(result.km_estimado).toBe(1125)
    expect(result.paradas.map((p) => p.titulo)).toEqual([
      'Saída de Campo Grande',
      'Posto Presidente Prudente',
      'Rota da Serpente',
    ])
    expect(result.paradas[0]!.data_prevista).toBe('2027-01-10')
    expect(result.paradas[0]!.horario_previsto).toBe('06:00')
    expect(result.paradas[2]!.data_prevista).toBe('2027-01-11')
    expect(result.paradas[2]!.horario_previsto).toBe('08h30–10h00')
    expect(result.paradas[1]!.dia_numero).toBe(1)
    expect(result.paradas[2]!.dia_numero).toBe(2)
    expect(result.checklist).toHaveLength(2)
  })

  it('aplica fallbacks em enums inválidos, números negativos e payload malformado', () => {
    const empty = sanitizeAiTripPlan(null)
    expect(empty.titulo).toBe('Viagem Planejada')
    expect(empty.paradas).toEqual([])
    expect(empty.checklist).toEqual([])

    const invalidEnums = sanitizeAiTripPlan({
      titulo: '',
      km_estimado: -100,
      paradas: [
        { dia_numero: 0, titulo: 'Parada sem tipo certo', tipo: 'cachoeira', km_previsto: -5 },
        { dia_numero: 99, titulo: '   ', tipo: 'parada' },
      ],
      checklist: [
        { categoria: 'comida', titulo: 'Levar água' },
        { categoria: 'geral', titulo: '' },
      ],
    })

    expect(invalidEnums.titulo).toBe('Viagem Planejada')
    expect(invalidEnums.km_estimado).toBeNull()
    expect(invalidEnums.paradas).toHaveLength(1)
    expect(invalidEnums.paradas[0]).toMatchObject({
      dia_numero: 1,
      titulo: 'Parada sem tipo certo',
      tipo: 'parada',
      km_previsto: null,
    })
    expect(invalidEnums.checklist).toEqual([{ categoria: 'geral', titulo: 'Levar água' }])
  })

  it('limita o máximo de 60 paradas e 25 itens no checklist', () => {
    const manyStops = Array.from({ length: 70 }, (_, i) => ({
      dia_numero: (i % 5) + 1,
      titulo: `Parada ${i + 1}`,
      tipo: 'parada',
      km_previsto: i * 50,
    }))
    const manyChecks = Array.from({ length: 35 }, (_, i) => ({
      categoria: 'geral',
      titulo: `Item ${i + 1}`,
    }))

    const result = sanitizeAiTripPlan({
      titulo: 'Expedição Sul',
      paradas: manyStops,
      checklist: manyChecks,
    })

    expect(result.paradas).toHaveLength(60)
    expect(result.checklist).toHaveLength(25)
  })
})

describe('sanitizeAiHelpLevel', () => {
  it('normaliza níveis válidos e aplica fallback médio para valores inválidos', () => {
    expect(sanitizeAiHelpLevel('basico')).toBe('basico')
    expect(sanitizeAiHelpLevel('MEDIO')).toBe('medio')
    expect(sanitizeAiHelpLevel(' avancado ')).toBe('avancado')
    expect(sanitizeAiHelpLevel('extremo')).toBe('medio')
    expect(sanitizeAiHelpLevel(null)).toBe('medio')
  })
})

