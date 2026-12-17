export interface ManualStep {
  title: string
  description: string
}

export interface ManualTip {
  variant: 'info' | 'warning'
  text: string
}

export interface ManualSection {
  id: string
  number: number
  shortTitle: string
  title: string
  summary: string
  steps: ManualStep[]
  tips: ManualTip[]
}

export interface ManualFaqItem {
  question: string
  answer: string
}

export const USER_MANUAL_META = {
  title: 'Manual de Uso — Meus Veículos',
  subtitle:
    'Diário de bordo multi-veículo offline-first: abastecimentos com IA, viagens, manutenção, rotinas periódicas e notificações.',
  pdfFilename: 'Manual-Meus-Veiculos.pdf',
} as const

export const USER_MANUAL_SECTIONS: readonly ManualSection[] = [
  {
    id: 'primeiros-passos',
    number: 1,
    shortTitle: 'Início & App',
    title: 'Primeiros Passos e Instalação como App (PWA)',
    summary:
      'O Meus Veículos funciona direto no navegador e pode ser instalado na tela inicial do celular como um aplicativo nativo, com tema escuro de alto contraste para leitura sob sol forte.',
    steps: [
      {
        title: 'Acesso e login protegido',
        description:
          'Entre com seu e-mail e senha. Sua sessão fica salva no aparelho para permitir abertura instantânea e uso offline mesmo quando você estiver em postos sem sinal.',
      },
      {
        title: 'Instalar no Android (Chrome / Edge)',
        description:
          'Toque no aviso de instalação exibido pelo navegador ou abra o menu do navegador (tres pontos) e escolha "Instalar aplicativo" ou "Adicionar à tela inicial".',
      },
      {
        title: 'Instalar no iPhone e iPad (Safari)',
        description:
          'Abra o site no Safari, toque no botão Compartilhar (quadrado com seta para cima) e selecione "Adicionar à Tela de Início". No iOS, instalar na Tela de Início também é obrigatório para receber notificações Push.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Após instalado, o app guarda os recursos essenciais em cache e abre mesmo sem internet na estrada.',
      },
    ],
  },
  {
    id: 'navegacao-offline',
    number: 2,
    shortTitle: 'Navegação & Offline',
    title: 'Navegação, Troca Rápida de Veículo e Modo Offline',
    summary:
      'Tudo foi pensado para uso rápido com uma mão só na estrada: seletor de veículo sempre no topo, três abas fixas embaixo e sincronização automática em segundo plano.',
    steps: [
      {
        title: 'Seletor rápido no cabeçalho',
        description:
          'Toque no nome do veículo no topo da tela para alternar em um toque entre suas motos e carros. O sistema memoriza o último veículo ativo automaticamente.',
      },
      {
        title: 'Três abas fixas na barra inferior',
        description:
          'Abastecer (painel principal e histórico), Viagem (roadbook, paradas, álbum e gastos) e Garagem (cadastro de veículos, manutenção, rotinas, pneus e documentos).',
      },
      {
        title: 'Menu lateral e sininho de alertas',
        description:
          'No canto superior direito você encontra o sininho de notificações, o indicador Online/Offline (com contador âmbar quando há itens na fila local) e o menu lateral com acesso a Assistente IA, Relatórios & Gráficos, Minha Conta e este Manual.',
      },
      {
        title: 'Fila offline inteligente (IndexedDB)',
        description:
          'Se abastecer ou fizer check-in em viagem sem internet, os dados e fotos ficam protegidos na fila local do aparelho e são enviados automaticamente assim que a conexão voltar.',
      },
    ],
    tips: [
      {
        variant: 'warning',
        text: 'Nunca limpe os dados do navegador enquanto houver um número âmbar de pendências no topo — aguarde ficar Online para sincronizar antes.',
      },
    ],
  },
  {
    id: 'garagem-veiculos',
    number: 3,
    shortTitle: 'Garagem',
    title: 'Garagem: Cadastrando Motos e Carros',
    summary:
      'Cadastre quantos veículos quiser com dados técnicos individuais. Cada veículo mantém seu próprio odômetro, consumo, planos de manutenção e histórico isolados.',
    steps: [
      {
        title: 'Adicionar veículo',
        description:
          'Vá em Garagem -> aba Veículos e toque em "Novo Veículo". Escolha o tipo (Moto ou Carro), informe apelido, marca, modelo, ano e placa (opcional).',
      },
      {
        title: 'Tanque, reserva e calibragem a frio',
        description:
          'Informe a capacidade do tanque em litros (obrigatória para validar abastecimentos), a reserva e a pressão recomendada a frio (dianteiro e traseiro em psi). Essa pressão aparece automaticamente nos lembretes de calibragem.',
      },
      {
        title: 'Data de entrega / NF e combustíveis aceitos',
        description:
          'Preencha a data de entrega ou emissão da NF para o sistema calcular corretamente os prazos de garantia de fábrica. Marque os combustíveis aceitos (Gasolina Comum, Aditivada, Premium/Podium, Etanol ou Diesel).',
      },
      {
        title: 'Veículo Padrão e Modo Uso Severo',
        description:
          'Defina seu veículo principal como Padrão. Ative "Modo Uso Severo" se rodar muito em trânsito intenso, terra, poeira ou carga pesada — isso reduz em 50% os intervalos dos itens severos na manutenção.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Ao cadastrar o primeiro veículo, abra a aba Manutenção para carregar o plano e as rotinas recomendadas em um toque.',
      },
    ],
  },
  {
    id: 'abastecer-ia',
    number: 4,
    shortTitle: 'Abastecer & IA',
    title: 'Abastecer: Foto Dupla com IA (OCR) e Regras de Consumo',
    summary:
      'Registre um abastecimento em segundos tirando foto da bomba e do painel (ou preenchendo manualmente). A IA extrai os números, e toda a matemática é calculada localmente.',
    steps: [
      {
        title: 'Anexar fotos (Bomba + Painel)',
        description:
          'Toque em "Registrar Abastecimento" na tela inicial. Você pode anexar até 2 fotos pela câmera ou galeria em qualquer ordem — o sistema extrai data, hora e GPS (EXIF) antes de comprimir as imagens.',
      },
      {
        title: 'Leitura automática com Gemini IA',
        description:
          'Quando estiver online, toque em "Ler fotos com IA". O sistema preenche litros, preço/L, valor pago, odômetro (km), pressão dos pneus (psi), tensão da bateria (V), AVG do painel, tipo de combustível e posto.',
      },
      {
        title: 'Preenchimento manual (Triângulo Automático)',
        description:
          'Se preferir digitar sem usar IA (ou estiver offline), basta informar 2 dos 3 valores (Litros, Preço/L ou Valor Pago) que o terceiro campo é calculado automaticamente.',
      },
      {
        title: 'Tanque Cheio vs Tanque Parcial',
        description:
          'Mantenha "Tanque Cheio" marcado sempre que completar até travar. Se colocar apenas uma fração, desmarque "Tanque Cheio": o app soma litros e valor nos totais e acumula para calcular a média real combinada no próximo tanque cheio.',
      },
      {
        title: 'Falta Foto do Painel e edição posterior',
        description:
          'Não conseguiu fotografar o painel na hora? Deixe o odômetro vazio ou marque "Falta Painel". O registro é salvo com a tag de pendência e o consumo é consolidado assim que você editar o odômetro depois.',
      },
      {
        title: 'Alerta de Tanque Incompatível e vínculo com Viagem',
        description:
          'Se a litragem lida ultrapassar 105% da capacidade do tanque do veículo selecionado, o modal alerta na hora e oferece um botão para trocar rapidamente para outro veículo compatível. Se houver uma viagem "Em andamento", o abastecimento também pode ser vinculado a ela automaticamente.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Se alguma foto mostrar tensão da bateria abaixo de 12,0V, o sistema detecta na telemetria e pode gerar alerta preventivo na Garagem.',
      },
    ],
  },
  {
    id: 'viagens-roadbook',
    number: 5,
    shortTitle: 'Viagem',
    title: 'Viagem: Roadbook, Planejador IA, Álbum, Gastos e Checklist',
    summary:
      'Organize passeios curtos ou expedições de vários dias com roteiro estruturado, cálculo de autonomia entre postos, álbum de fotos, controle financeiro e checklist de bagagem.',
    steps: [
      {
        title: 'Criar viagem manual ou com Planejador IA',
        description:
          'Na aba Viagem, toque em "Nova Viagem" para montar seu roteiro ou use o "Planejador com IA" informando origem, destino, dias e perfil de parada — a IA sugere paradas por dia, abastecimentos e itens de checklist para você revisar antes de salvar.',
      },
      {
        title: 'Iniciar e finalizar com odômetro',
        description:
          'Ao sair, toque em "Iniciar Viagem" e informe o odômetro inicial. Os abastecimentos feitos durante a viagem passam a ser vinculados a ela. Ao chegar, finalize com o odômetro final para consolidar km rodados, consumo médio e custo por km da viagem.',
      },
      {
        title: 'Roadbook, Autonomia e GPS externo',
        description:
          'Adicione paradas por dia (saída, combustível, almoço, ponto turístico, pernoite), reordene com as setas, veja alertas de autonomia caso a distância até o próximo posto ultrapasse a autonomia segura do tanque e abra a rota direto no Google Maps ou Waze.',
      },
      {
        title: 'Check-in offline, Álbum, Gastos e Checklist',
        description:
          'Marque paradas visitadas com 1 toque (funciona offline), guarde fotos na aba Álbum separadas por dia, registre pedágios/hospedagem/alimentação na aba Gastos e confira itens essenciais na aba Checklist. No fim, gere o Card de Compartilhamento com o resumo da viagem.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Use o botão "Abrir rota do dia no Maps" para enviar todas as paradas daquele dia já ordenadas para o navegador GPS.',
      },
    ],
  },
  {
    id: 'manutencao-garantia',
    number: 6,
    shortTitle: 'Manutenção',
    title: 'Manutenção, Garantia e Modo Uso Severo',
    summary:
      'Controle revisões obrigatórias de garantia e trocas por desgaste usando o odômetro unificado do veículo (abastecimentos + serviços + componentes).',
    steps: [
      {
        title: 'Carregar plano sugerido',
        description:
          'Em Garagem -> Manutenção -> aba Garantia (ou no Resumo), carregue o plano oficial CFMOTO IBEX 700, Moto ou Carro em um toque. Você pode editar qualquer regra ou criar regras personalizadas.',
      },
      {
        title: 'Marco Fixo (Garantia) vs Odômetro Real (Desgaste)',
        description:
          'Regras de "Marco Fixo" acompanham os marcos da concessionária (ex.: 1.000 km ±100 km ou 3 meses ±9 dias, depois a cada 5.000 km ±500 km ou 6 meses ±18 dias). Regras de "Odômetro Real" calculam a próxima troca somando o intervalo ao odômetro em que o último serviço foi feito.',
      },
      {
        title: 'Efeito do Modo Uso Severo (-50%)',
        description:
          'Quando o Uso Severo está ativado na Garagem, todos os itens marcados com redução severa (ex.: óleo do motor, filtro de óleo, corrente, filtro de ar, pastilhas) têm o intervalo reduzido pela metade automaticamente.',
      },
      {
        title: 'Registrar serviços e comprovantes',
        description:
          'Toque em "Registrar Revisão / Serviço" (ou diretamente no botão de ação do alerta). Informe data, odômetro, valor, oficina, vincule à regra correspondente e anexe foto ou PDF da nota fiscal/comprovante.',
      },
    ],
    tips: [
      {
        variant: 'warning',
        text: 'Sempre vincule o serviço à regra do plano (campo "Regra vinculada") para o sistema zerar a contagem e calcular corretamente o próximo vencimento.',
      },
    ],
  },
  {
    id: 'rotinas-periodicas',
    number: 7,
    shortTitle: 'Rotinas 15d',
    title: 'Rotinas Periódicas em 1 Toque (Calibragem, Água, Corrente e Óleo)',
    summary:
      'Para cuidados frequentes que não são trocas de oficina, use a aba Rotinas: lembretes simples em dias com baixa em um toque.',
    steps: [
      {
        title: 'Ativar rotinas recomendadas',
        description:
          'Em Garagem -> Manutenção -> aba Rotinas, toque em "Ativar Rotinas Recomendadas". Para motos, vêm calibragem de pneus (15 dias), corrente (15 dias), água/arrefecimento (15 dias) e nível do óleo (30 dias). Para carros, calibragem (15d), água/limpador (15d) e nível do óleo (30d).',
      },
      {
        title: 'Personalizar intervalo e ver recomendação',
        description:
          'Toque no ícone de lápis em qualquer rotina para escolher o intervalo em dias que preferir (ex.: 10, 15, 20 ou 30 dias) ou desativar o que não se aplica (como água em moto refrigerada a ar). Cada rotina exibe a recomendação técnica e mostra um aviso amigável caso você escolha um prazo muito acima do ideal.',
      },
      {
        title: 'Criar rotinas personalizadas',
        description:
          'Toque em "Nova Rotina" para criar qualquer lembrete recorrente (ex.: conferir estepe a cada 60 dias, lavar moto a cada 20 dias, lubrificar cabos).',
      },
      {
        title: 'Confirmar em 1 toque ("Verificado hoje")',
        description:
          'Assim que calibrar os pneus ou conferir a água, toque em "Verificado hoje". O sistema atualiza a data e reagenda automaticamente o próximo alerta para hoje + intervalo configurado.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Se você cadastrou a pressão a frio do veículo (ex.: 32,6 / 36,2 psi), o alerta de calibragem já mostra esses números na notificação para você não precisar lembrar no posto.',
      },
    ],
  },
  {
    id: 'pneus-pecas-docs',
    number: 8,
    shortTitle: 'Pneus & Docs',
    title: 'Pneus (DOT e TWI), Bateria/Peças e Seguro/Documentos',
    summary:
      'Acompanhe o desgaste real de pneus, kit relação, pastilhas e bateria, além de manter apólice de seguro, telefone 24h e documentos do veículo sempre à mão.',
    steps: [
      {
        title: 'Pneus com DOT e medição TWI',
        description:
          'Na aba Pneus, cadastre dianteiro, traseiro ou jogo completo com código DOT (4 dígitos, ex.: 2426) para controlar a validade de 5 anos a partir da fabricação e registre a profundidade do sulco (TWI): abaixo de 2,0 mm gera Atenção e até 1,6 mm indica Troca.',
      },
      {
        title: 'Bateria, transmissão e pastilhas',
        description:
          'Na aba Peças, monitore kit relação/correia, pastilhas e bateria. Ao substituir um componente, o app arquiva o histórico com duração em km, meses e custo por km para comparar marcas. Leituras de bateria abaixo de 12,0V no painel geram alerta automático.',
      },
      {
        title: 'Seguro, Assistência 24h, IPVA, CRLV-e e CNH',
        description:
          'Na aba Docs, salve apólice, seguradora, número do documento, vencimento e telefone de emergência 24h (com botão de discagem direta em caso de pane na estrada). Os alertas avisam antes do vencimento.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Os dados de Seguro e Documentos ficam salvos em cache local para você conseguir consultar telefone da assistência 24h mesmo sem sinal na rodovia.',
      },
    ],
  },
  {
    id: 'notificacoes-push',
    number: 9,
    shortTitle: 'Notificações',
    title: 'Notificações Web Push e Central no Sininho',
    summary:
      'Receba alertas no celular e no computador mesmo com o app fechado, separados por item e configurados do seu jeito.',
    steps: [
      {
        title: 'Ativar em cada aparelho',
        description:
          'Toque no sininho no topo da tela -> aba "Configurar Push" -> "Ativar Agora". Por segurança dos navegadores, você ativa 1 vez em cada aparelho (ex.: uma vez no celular e outra no computador). Use "Testar Push" para validar a entrega.',
      },
      {
        title: 'Escolher categorias e personalizar antecedência',
        description:
          'Ligue ou desligue separadamente: Rotinas Periódicas, Manutenção & Troca de Óleo, Pneus/Bateria/Peças e Seguro/IPVA/CNH. Defina também o horário preferido do resumo diário (06h às 22h), quantos km antes deseja ser avisado de revisões (recomendado: 500 km) e quantos dias antes para documentos (recomendado: 30 dias).',
      },
      {
        title: 'Disparo automático por tempo e por odômetro',
        description:
          'Um ciclo automático roda de hora em hora respeitando o seu horário preferido. Além disso, sempre que você salva um abastecimento com novo odômetro ou tensão da bateria, o sistema verifica imediatamente se alguma troca ou pneu entrou na janela de alerta.',
      },
      {
        title: 'Histórico no sininho (aba Recentes)',
        description:
          'Mesmo sem push ativado no navegador, todos os alertas ficam salvos na aba "Recentes" do sininho. Toque em qualquer alerta para abrir direto a aba correspondente na Garagem.',
      },
    ],
    tips: [
      {
        variant: 'warning',
        text: 'No iPhone/iPad, o Web Push só aparece se você abrir o app pelo ícone adicionado à Tela de Início (não funciona em aba comum do Safari).',
      },
    ],
  },
  {
    id: 'relatorios-assistente',
    number: 10,
    shortTitle: 'Relatórios & IA',
    title: 'Relatórios, Gráficos e Assistente IA',
    summary:
      'Transforme seus abastecimentos em indicadores claros de eficiência, custo real e comparativos, além de conversar com seus dados usando o Assistente IA.',
    steps: [
      {
        title: 'Relatórios & Gráficos',
        description:
          'Abra o menu lateral -> "Relatórios & Gráficos". Filtre por período (30d, 90d, 6 meses, ano ou tudo) e por tipo de combustível. Acompanhe média geral em km/L, autonomia estimada do tanque e da reserva, custo por km, gasto médio mensal, ritmo de rodagem, gráficos de evolução, recordes e ranking de postos.',
      },
      {
        title: 'Assistente IA',
        description:
          'Abra o menu lateral -> "Assistente IA". Faça perguntas em português natural, como "Qual posto está valendo mais a pena?", "Resumo dos últimos 30 dias" ou "Compare todos os veículos da Garagem". O histórico das conversas fica salvo para você retomar quando quiser.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Abastecimentos com "Tanque Cheio" geram curvas de consumo muito mais precisas nos gráficos.',
      },
    ],
  },
  {
    id: 'conta-privacidade',
    number: 11,
    shortTitle: 'Conta & Cotas',
    title: 'Minha Conta, Cotas de IA e Privacidade',
    summary:
      'Gerencie seus dados de acesso, acompanhe o uso diário de recursos de inteligência artificial e mantenha total controle sobre sua conta.',
    steps: [
      {
        title: 'Dados de acesso',
        description:
          'No menu lateral -> "Minha Conta", você pode atualizar seu nome de exibição, solicitar troca de e-mail (com confirmação) e alterar sua senha.',
      },
      {
        title: 'Plano e cota diária de IA',
        description:
          'Na mesma tela você acompanha seu plano (Grátis ou Pro) e o consumo diário de leituras de foto (OCR) e perguntas ao Assistente IA. Caso atinja o limite diário, os lançamentos manuais e offline continuam funcionando normalmente sem restrições.',
      },
      {
        title: 'Privacidade e desativação',
        description:
          'Seus veículos, abastecimentos e fotos privadas são isolados por usuário (Row Level Security no Supabase). Caso deseje encerrar o acesso, há opção de desativação da conta no final da página.',
      },
    ],
    tips: [
      {
        variant: 'info',
        text: 'Você pode baixar este manual completo em PDF a qualquer momento pela tela Manual de Uso, mesmo offline.',
      },
    ],
  },
]

export const USER_MANUAL_FAQS: readonly ManualFaqItem[] = [
  {
    question: 'Preciso ativar as notificações no celular e no computador?',
    answer:
      'Sim, 1 vez em cada aparelho que você quiser que receba alertas. Depois disso, os dois ficam vinculados à sua conta e recebem simultaneamente, enquanto suas preferências e rotinas permanecem sincronizadas entre eles.',
  },
  {
    question: 'Por que no iPhone não consigo ativar o Push direto pelo Safari?',
    answer:
      'A Apple exige que o site seja adicionado à Tela de Início primeiro (Compartilhar -> Adicionar à Tela de Início). Ao abrir pelo ícone criado na tela inicial, o botão "Ativar Agora" funciona normalmente.',
  },
  {
    question: 'E se eu estiver em um posto sem internet?',
    answer:
      'Preencha normalmente os dados (ou anexe as fotos) e salve. O lançamento entra na fila local (IndexedDB), aparece no histórico como pendente e sincroniza sozinho assim que o sinal voltar.',
  },
  {
    question: 'Esqueci ou não consegui tirar foto do painel. Perco a média?',
    answer:
      'Não. Salve o abastecimento sem odômetro (tag "Falta Painel"). Quando editar e informar o odômetro depois, ou no próximo abastecimento com odômetro válido, o sistema recalcula e consolida o consumo automaticamente.',
  },
  {
    question: 'Como funciona o cálculo quando abasteço sem encher o tanque?',
    answer:
      'Desmarque "Tanque Cheio". Os litros e o valor entram nos totais imediatamente, mas a média km/L aguarda o próximo abastecimento com "Tanque Cheio" do mesmo veículo para calcular o consumo real combinado de todo o período.',
  },
  {
    question: 'Posso mudar o intervalo de 15 dias da calibragem, água ou corrente?',
    answer:
      'Sim. Todas as rotinas são 100% personalizáveis. Você escolhe qualquer quantidade de dias (ex.: 10, 15, 20 ou 30 dias), vê a recomendação técnica do app e pode silenciar ou pausar itens que não se aplicam ao seu veículo.',
  },
  {
    question: 'O que muda quando ativo o Modo Uso Severo?',
    answer:
      'Todos os itens de manutenção e componentes marcados com redução severa têm o intervalo em km e meses reduzido em 50% automaticamente (ideal para trânsito pesado, terra, poeira ou uso extremo).',
  },
  {
    question: 'Minhas fotos da bomba, painel e comprovantes ficam públicas?',
    answer:
      'Não. Todas as fotos e comprovantes ficam em buckets privados no Supabase Storage com acesso autenticado restrito exclusivamente ao dono da conta.',
  },
]

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function filterManualSections(query: string): ManualSection[] {
  const normalized = normalizeSearchText(query)
  if (!normalized) {
    return [...USER_MANUAL_SECTIONS]
  }

  return USER_MANUAL_SECTIONS.filter((section) => {
    const haystack = [
      section.shortTitle,
      section.title,
      section.summary,
      ...section.steps.flatMap((s) => [s.title, s.description]),
      ...section.tips.map((t) => t.text),
    ]
      .join(' ')
      .toString()

    return normalizeSearchText(haystack).includes(normalized)
  })
}

