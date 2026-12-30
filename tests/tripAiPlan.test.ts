import { describe, expect, it } from 'vitest'
import {
  sanitizeAiAnchors,
  sanitizeAiHelpLevel,
  sanitizeAiTripPlan,
} from '../app/utils/tripAiPlan'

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

describe('paradas obrigatórias e metadados dinâmicos no plano IA', () => {
  it('preserva tipo_vinculo, tempo_parada_min, janela_fecha, compromisso_ate e perfil_terreno', () => {
    const result = sanitizeAiTripPlan({
      titulo: 'Campo Grande → Curitiba (Rota Biker)',
      paradas: [
        {
          dia_numero: 1,
          titulo: 'Maringá (casa do parente)',
          tipo: 'hospedagem',
          tipo_vinculo: 'pernoite',
          tempo_parada_min: 0,
          perfil_terreno: 'simples',
        },
        {
          dia_numero: 3,
          titulo: 'Parada Rota 218',
          tipo: 'ponto_turistico',
          tipo_vinculo: 'obrigatorio',
          tempo_parada_min: 20,
          janela_fecha: '17h',
          perfil_terreno: 'serra',
        },
        {
          dia_numero: 4,
          titulo: 'CFMOTO Brava Motors',
          tipo: 'chegada',
          tipo_vinculo: 'compromisso',
          compromisso_ate: '12h30',
          janela_fecha: '25:99',
          tempo_parada_min: 999,
          perfil_terreno: 'invalido',
        },
      ],
    })

    expect(result.paradas[0]).toMatchObject({
      tipo_vinculo: 'pernoite',
      tempo_parada_min: 0,
      perfil_terreno: 'simples',
      janela_fecha: null,
      compromisso_ate: null,
    })
    expect(result.paradas[1]).toMatchObject({
      tipo_vinculo: 'obrigatorio',
      tempo_parada_min: 20,
      janela_fecha: '17:00',
      perfil_terreno: 'serra',
    })
    expect(result.paradas[2]).toMatchObject({
      tipo_vinculo: 'compromisso',
      compromisso_ate: '12:30',
      janela_fecha: null,
      tempo_parada_min: null,
      perfil_terreno: null,
    })
  })

  it('sanitizeAiAnchors limpa âncoras, aplica fallback obrigatorio e ignora vazios', () => {
    const anchors = sanitizeAiAnchors([
      {
        local: '  Maringá (casa do parente) ',
        tipo_vinculo: 'pernoite',
        dia_numero: 1,
      },
      {
        local: 'Todos os pontos da Rota Biker (carimbos)',
        tipo_vinculo: 'desconhecido',
        dia_numero: 3,
        horario_limite: '17h00',
      },
      {
        local: 'CFMOTO Brava Motors',
        tipo_vinculo: 'COMPROMISSO',
        dia_numero: 4,
        horario_limite: '12:30',
      },
      { local: '   ', tipo_vinculo: 'obrigatorio' },
    ])

    expect(anchors).toEqual([
      {
        local: 'Maringá (casa do parente)',
        tipo_vinculo: 'pernoite',
        dia_numero: 1,
        horario_limite: null,
      },
      {
        local: 'Todos os pontos da Rota Biker (carimbos)',
        tipo_vinculo: 'obrigatorio',
        dia_numero: 3,
        horario_limite: '17:00',
      },
      {
        local: 'CFMOTO Brava Motors',
        tipo_vinculo: 'compromisso',
        dia_numero: 4,
        horario_limite: '12:30',
      },
    ])
  })
})

