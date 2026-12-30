import { describe, expect, it } from 'vitest'
import {
  extractScheduleTimeFromText,
  inferLegacyStopSchedule,
  inferLegacyTripDates,
  isRotaBikerCuritibaTrip,
} from '../app/utils/tripBackfill'

describe('tripBackfill', () => {
  const rotaBikerTrip = {
    titulo: 'Expedição CFMOTO IBEX 700: Campo Grande → Rota Biker → Curitiba',
    origem: 'Campo Grande (MS)',
    destino: 'Curitiba (PR)',
    observacoes: 'Revisão dos 5.000 km na CFMOTO Brava Motors.',
    data_prevista_inicio: null,
    data_prevista_fim: null,
  }

  it('extrai horários no início das observações de paradas legadas', () => {
    expect(extractScheduleTimeFromText('05h39 – 06h15. Abre às 06h00.')).toBe('05h39–06h15')
    expect(extractScheduleTimeFromText('~12h51 Oficina aberta.')).toBe('~12h51')
    expect(extractScheduleTimeFromText('06:00 - 06:30 Saída')).toBe('06:00–06:30')
    expect(extractScheduleTimeFromText('Parada obrigatória para abastecer')).toBeNull()
  })

  it('identifica a viagem Rota Biker e infere datas 15/01/2027 a 18/01/2027 apenas quando vazias', () => {
    expect(isRotaBikerCuritibaTrip(rotaBikerTrip)).toBe(true)
    expect(inferLegacyTripDates(rotaBikerTrip)).toEqual({
      data_prevista_inicio: '2027-01-15',
      data_prevista_fim: '2027-01-18',
    })

    // Nunca sobrescreve viagem já datada pelo usuário
    expect(
      inferLegacyTripDates({
        ...rotaBikerTrip,
        data_prevista_inicio: '2027-02-01',
      }),
    ).toBeNull()

    expect(
      inferLegacyTripDates({
        titulo: 'Bate-volta local',
        origem: 'Campo Grande',
        destino: 'Bonito',
        observacoes: null,
        data_prevista_inicio: null,
        data_prevista_fim: null,
      }),
    ).toBeNull()
  })

  it('preenche datas e horários oficiais do PDF nas paradas de sexta, sábado, domingo e segunda', () => {
    const stops = [
      { dia_numero: 1, titulo: 'Saída Campo Grande', tipo: 'saida', local_busca: 'R. Santa Gertrúdes, 60', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 1, titulo: 'Auto Posto R.A Ipiranga', tipo: 'abastecimento', local_busca: 'Santa Rita do Pardo, MS', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 1, titulo: 'Posto da Ponte (Petrobras)', tipo: 'abastecimento', local_busca: 'Presidente Epitácio, SP', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 1, titulo: 'Maringá (PR)', tipo: 'hospedagem', local_busca: 'Maringá, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 2, titulo: 'Passeio urbano em Maringá', tipo: 'parada', local_busca: 'Maringá, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: 'Saída de Maringá', tipo: 'saida', local_busca: 'Maringá, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: '1. MAPY - Restaurante e Café', tipo: 'abastecimento', local_busca: 'Mauá da Serra, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: '2. Parada Rota 218', tipo: 'ponto_turistico', local_busca: 'Carlópolis, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: '3. Pro Tork', tipo: 'ponto_turistico', local_busca: 'Siqueira Campos, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: '4. Posto Rota 090', tipo: 'abastecimento', local_busca: 'Piraí do Sul, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: '5. Rota 513', tipo: 'ponto_turistico', local_busca: 'Itaiacoca, Ponta Grossa, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 3, titulo: 'Pernoite Ponta Grossa', tipo: 'hospedagem', local_busca: 'Ponta Grossa, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 4, titulo: 'Saída de Ponta Grossa', tipo: 'saida', local_busca: 'Ponta Grossa, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 4, titulo: '6. Serpenteando Café', tipo: 'ponto_turistico', local_busca: 'Bocaiúva do Sul, PR', observacoes: null, data_prevista: null, horario_previsto: null },
      { dia_numero: 4, titulo: 'CFMOTO Brava Motors', tipo: 'chegada', local_busca: 'Curitiba, PR', observacoes: null, data_prevista: null, horario_previsto: null },
    ]

    const patches = stops.map((stop) => inferLegacyStopSchedule(rotaBikerTrip, stop, stops))
    expect(patches).toEqual([
      {
        data_prevista: '2027-01-15',
        horario_previsto: '06h00 (MS)',
        latitude: -20.41735,
        longitude: -54.638389,
        fuso_iana: 'America/Campo_Grande',
        tipo_vinculo: 'obrigatorio',
        tempo_parada_min: 0,
      },
      {
        data_prevista: '2027-01-15',
        horario_previsto: '06h–22h',
        local_busca: 'MS-338, 1617 - Santa Rita do Pardo - MS',
        latitude: -21.305664,
        longitude: -52.823934,
        fuso_iana: 'America/Campo_Grande',
        tipo_vinculo: 'autonomia',
        tempo_parada_min: 15,
        janela_fecha: '22:00',
      },
      {
        data_prevista: '2027-01-15',
        horario_previsto: 'Almoço (24h)',
        local_busca: 'Rod. Raposo Tavares (SP-270), s/n - Vila Recreio, Presidente Epitácio - SP',
        latitude: -21.780334,
        longitude: -52.152482,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'autonomia',
        tempo_parada_min: 50,
      },
      {
        data_prevista: '2027-01-15',
        horario_previsto: '15h30–17h00',
        latitude: -23.421,
        longitude: -51.933056,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'pernoite',
        tempo_parada_min: 0,
      },
      {
        data_prevista: '2027-01-16',
        horario_previsto: 'Passeio / tanque cheio',
        latitude: -23.421,
        longitude: -51.933056,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'opcional',
        tempo_parada_min: 30,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '04h00',
        latitude: -23.421,
        longitude: -51.933056,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'obrigatorio',
        tempo_parada_min: 0,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '05h39–06h15',
        local_busca: 'BR-376 (Rod. do Café), km 296 - Serra do Cadeado, Mauá da Serra - PR',
        latitude: -23.912213,
        longitude: -51.184492,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'autonomia',
        tempo_parada_min: 35,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '10h32–10h47',
        local_busca: 'Rod. PR-218, km 11 (R. Benedito Salles, 2639 · Caldo de Cana do Amaral) - Carlópolis - PR',
        latitude: -23.41976,
        longitude: -49.70885,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'opcional',
        tempo_parada_min: 15,
        janela_fecha: '17:00',
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '11h44–12h44',
        local_busca: 'Rod. PR-092, km 280,4 (Super Posto) / R. Penido Rosa, 50 - Siqueira Campos - PR',
        latitude: -23.6889,
        longitude: -49.8256,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'opcional',
        tempo_parada_min: 50,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '14h55–15h15',
        local_busca: 'Rod. PR-090, km 147 - Piraí do Sul - PR',
        latitude: -24.537761,
        longitude: -49.959283,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'autonomia',
        tempo_parada_min: 15,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '16h40–16h55',
        local_busca: 'Rod. PR-513 (Estr. Pery Pereira Costa, 500 m do Buraco do Padre) - Itaiacoca, Ponta Grossa - PR',
        latitude: -25.142165,
        longitude: -49.981155,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'opcional',
        tempo_parada_min: 15,
      },
      {
        data_prevista: '2027-01-17',
        horario_previsto: '~17h15',
        latitude: -25.0945,
        longitude: -50.1633,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'pernoite',
        tempo_parada_min: 0,
      },
      {
        data_prevista: '2027-01-18',
        horario_previsto: '07h30',
        latitude: -25.0945,
        longitude: -50.1633,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'obrigatorio',
        tempo_parada_min: 0,
      },
      {
        data_prevista: '2027-01-18',
        horario_previsto: '11h01–11h16',
        local_busca: 'BR-476 (Estr. da Ribeira / Rastro da Serpente), km 71 - Bocaiúva do Sul - PR',
        latitude: -25.07777,
        longitude: -49.086298,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'opcional',
        tempo_parada_min: 15,
        perfil_terreno: 'serra',
      },
      {
        data_prevista: '2027-01-18',
        horario_previsto: '~12h51',
        local_busca: 'Rua Desembargador Westphalen, 2747 - Loja 01, Parolin, Curitiba - PR',
        latitude: -25.4525,
        longitude: -49.2789,
        fuso_iana: 'America/Sao_Paulo',
        tipo_vinculo: 'compromisso',
        tempo_parada_min: 0,
        janela_fecha: '18:00',
      },
    ])
  })

  it('nunca sobrescreve data/horário/GPS já editados manualmente e extrai horário genérico em outras viagens', () => {
    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 3,
          titulo: '1. MAPY - Restaurante e Café',
          tipo: 'abastecimento',
          local_busca: 'Mauá da Serra, PR',
          observacoes: null,
          data_prevista: '2027-01-20',
          horario_previsto: '07:00',
          latitude: -23.912213,
          longitude: -51.184492,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 35,
        },
        [],
      ),
    ).toEqual({
      local_busca: 'BR-376 (Rod. do Café), km 296 - Serra do Cadeado, Mauá da Serra - PR',
    })

    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 3,
          titulo: '1. MAPY - Restaurante e Café',
          tipo: 'abastecimento',
          local_busca: 'BR-376, km 296 - Personalizado',
          observacoes: null,
          data_prevista: '2027-01-20',
          horario_previsto: '07:00',
          latitude: -23.912213,
          longitude: -51.184492,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 35,
        },
        [],
      ),
    ).toBeNull()

    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 3,
          titulo: '1. MAPY - Restaurante e Café',
          tipo: 'abastecimento',
          local_busca: 'Mauá da Serra, PR',
          observacoes: null,
          data_prevista: '2027-01-20',
          horario_previsto: '07:00',
          latitude: null,
          longitude: null,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 35,
        },
        [],
      ),
    ).toEqual({
      local_busca: 'BR-376 (Rod. do Café), km 296 - Serra do Cadeado, Mauá da Serra - PR',
      latitude: -23.912213,
      longitude: -51.184492,
    })

    expect(
      inferLegacyStopSchedule(
        {
          titulo: 'Passeio Serra',
          origem: 'São Paulo',
          destino: 'Campos do Jordão',
          observacoes: null,
          data_prevista_inicio: null,
        },
        {
          dia_numero: 1,
          titulo: 'Café na estrada',
          tipo: 'descanso',
          local_busca: null,
          observacoes: '08h15–08h45 parada para café',
          data_prevista: null,
          horario_previsto: null,
        },
        [],
      ),
    ).toEqual({ horario_previsto: '08h15–08h45' })
  })

  it('corrige coordenadas legadas antigas para os pinos exatos sem sobrescrever coordenadas personalizadas', () => {
    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 1,
          titulo: 'Abastecimento 1 - Auto Posto R.A Ipiranga',
          tipo: 'abastecimento',
          local_busca: 'MS-338, 1617 - Santa Rita do Pardo - MS',
          observacoes: null,
          data_prevista: '2027-01-15',
          horario_previsto: '06h–22h',
          latitude: -21.303027,
          longitude: -52.826224,
          fuso_iana: 'America/Campo_Grande',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 15,
          janela_fecha: '22:00',
        },
        [],
      ),
    ).toEqual({ latitude: -21.305664, longitude: -52.823934 })

    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 1,
          titulo: 'Abastecimento 2 - Posto da Ponte',
          tipo: 'abastecimento',
          local_busca: 'Presidente Epitácio, SP',
          observacoes: null,
          data_prevista: '2027-01-15',
          horario_previsto: 'Almoço (24h)',
          latitude: -21.766858,
          longitude: -52.109643,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 50,
        },
        [],
      ),
    ).toEqual({
      local_busca: 'Rod. Raposo Tavares (SP-270), s/n - Vila Recreio, Presidente Epitácio - SP',
      latitude: -21.780334,
      longitude: -52.152482,
    })

    // Coordenadas antigas estimadas da Rota Biker (ex.: Rota 218 e Serpenteando Café)
    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 3,
          titulo: '2. Parada Rota 218',
          tipo: 'ponto_turistico',
          local_busca: 'Carlópolis, PR',
          observacoes: null,
          data_prevista: '2027-01-17',
          horario_previsto: '10h32–10h47',
          latitude: -23.4278,
          longitude: -49.7214,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'opcional',
          tempo_parada_min: 15,
          janela_fecha: '17:00',
        },
        [],
      ),
    ).toEqual({
      local_busca: 'Rod. PR-218, km 11 (R. Benedito Salles, 2639 · Caldo de Cana do Amaral) - Carlópolis - PR',
      latitude: -23.41976,
      longitude: -49.70885,
    })

    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 4,
          titulo: '6. Serpenteando Café',
          tipo: 'ponto_turistico',
          local_busca: 'Bocaiúva do Sul, PR',
          observacoes: null,
          data_prevista: '2027-01-18',
          horario_previsto: '11h01–11h16',
          latitude: -25.1742,
          longitude: -49.0911,
          fuso_iana: 'America/Sao_Paulo',
          tipo_vinculo: 'opcional',
          tempo_parada_min: 15,
          perfil_terreno: 'serra',
        },
        [],
      ),
    ).toEqual({
      local_busca: 'BR-476 (Estr. da Ribeira / Rastro da Serpente), km 71 - Bocaiúva do Sul - PR',
      latitude: -25.07777,
      longitude: -49.086298,
    })

    // Coordenada e endereço detalhado personalizados pelo usuário não são sobrescritos
    expect(
      inferLegacyStopSchedule(
        rotaBikerTrip,
        {
          dia_numero: 1,
          titulo: 'Abastecimento 1 - Auto Posto R.A Ipiranga',
          tipo: 'abastecimento',
          local_busca: 'MS-338, 1617 - Santa Rita do Pardo - MS',
          observacoes: null,
          data_prevista: '2027-01-15',
          horario_previsto: '06h–22h',
          latitude: -21.31,
          longitude: -52.83,
          fuso_iana: 'America/Campo_Grande',
          tipo_vinculo: 'autonomia',
          tempo_parada_min: 15,
          janela_fecha: '22:00',
        },
        [],
      ),
    ).toBeNull()
  })
})

