import { GoogleGenAI, Type } from '@google/genai'
import { serverSupabaseUser } from '#supabase/server'
import {
  sanitizeAiAnchors,
  sanitizeAiHelpLevel,
  sanitizeAiTripPlan,
  type AiTripHelpLevel,
  type AiTripPlanResult,
} from '~/utils/tripAiPlan'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

interface VehicleContextInput {
  apelido?: string | null
  marca?: string | null
  modelo?: string | null
  tipo?: string | null
  capacidadeTanqueLitros?: number | null
  reservaLitros?: number | null
  combustiveisAceitos?: string[] | null
  mediaKmPorL?: number | null
  autonomySafeKm?: number | null
  autonomiaSeguraKm?: number | null
}

interface PlanTripRequestBody {
  prompt?: string
  dias?: number | null
  estilo?: string | null
  helpLevel?: string | null
  dataPrevistaInicio?: string | null
  pdfBase64?: string | null
  pdfFileName?: string | null
  anchors?: unknown
  vehicleContext?: VehicleContextInput | null
}

interface GeminiModelAttempt {
  model: string
  thinkingConfig?: { thinkingBudget: number }
}

const MAX_PROMPT_LENGTH = 12_000
const MAX_PDF_BASE64_LENGTH = 4_200_000

const PLANNER_MODEL_ATTEMPTS: GeminiModelAttempt[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.5-flash', thinkingConfig: { thinkingBudget: 0 } },
]

const TEMPERATURE_BY_LEVEL: Record<AiTripHelpLevel, number> = {
  basico: 0.15,
  medio: 0.3,
  avancado: 0.45,
}

function extractReadableGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Falha ao montar roteiro com Gemini Flash.'
  let msg = raw.trim()

  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string } }
    if (parsed?.error?.message) {
      msg = parsed.error.message.trim()
    }
  } catch {
    // Mantém mensagem bruta caso não seja JSON serializado
  }

  const lower = msg.toLowerCase()
  if (lower.includes('api key not valid') || lower.includes('permission denied')) {
    return 'Chave da API Gemini inválida ou sem permissão.'
  }
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'Limite de uso da API Gemini atingido temporariamente. Tente novamente em instantes.'
  }
  if (lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return 'Serviço Gemini temporariamente sobrecarregado. Tente novamente em instantes.'
  }

  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg
}

function stripJsonCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
}

function stripPdfDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',')
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1).trim()
  }
  return raw.trim()
}

function buildLevelInstructions(helpLevel: AiTripHelpLevel): string {
  switch (helpLevel) {
    case 'basico':
      return [
        'NÍVEL DE AJUDA ESCOLHIDO: BÁSICO (FIEL AO PLANO).',
        '- Transcreva e estruture FIELMENTE o plano fornecido no texto e/ou PDF sem inventar nem adicionar paradas extras.',
        '- Preserve os dias (dia_numero), a ordem exata, os títulos, as hospedagens, as quilometragens informadas e as observações originais do plano.',
        '- Preencha apenas local_busca (cidade/ponto pesquisável no Google Maps e Waze) quando identificável pelo nome da parada.',
        '- No checklist, inclua APENAS itens explicitamente mencionados no texto/PDF do usuário; se o plano não listar checklist, retorne checklist: [].',
      ].join('\n')
    case 'avancado':
      return [
        'NÍVEL DE AJUDA ESCOLHIDO: AVANÇADO (GUIA COMPLETO DE ESTRADA).',
        '- Mantenha 100% das paradas, dias, cidades e regras obrigatórias definidas no texto/PDF, sem omitir nem contrariar nada do plano original.',
        '- Enriquecer o roadbook como guia rodoviário experiente: sugira mirantes/pontos turísticos relevantes na rota ("ponto_turistico"), paradas de descanso/café ("descanso"), sugestões práticas de região/pernoite ("hospedagem" se não estiver definida), alertas de serra/pedágios/rodovias e paradas estratégicas de "abastecimento" compatíveis com a autonomia e combustível do veículo.',
        '- Monte um checklist detalhado e completo de 8 a 12 itens sob medida para o veículo, duração e clima/região da viagem.',
        '- Em observacoes gerais da viagem, dê dicas práticas de estrada, serra, pedágios e combustível, lembrando que estimativas extras devem ser conferidas no GPS.',
      ].join('\n')
    default:
      return [
        'NÍVEL DE AJUDA ESCOLHIDO: MÉDIO (COMPLETAR E PROTEGER AUTONOMIA).',
        '- Mantenha 100% das paradas, dias, cidades, hospedagens e regras definidas no texto e/ou PDF do usuário.',
        '- Complete apenas as lacunas: estime km_estimado/km_previsto quando faltarem, preencha local_busca pesquisável para Google Maps e Waze, e insira paradas de "abastecimento" apenas onde algum trecho ultrapassar a autonomia segura do veículo.',
        '- Monte um checklist enxuto e prático de 5 a 8 itens adequado ao tipo do veículo e ao roteiro.',
        '- Em observacoes gerais da viagem, inclua dicas breves de abastecimento/autonomia e indique que valores estimados devem ser conferidos no GPS.',
      ].join('\n')
  }
}

export default defineEventHandler(async (event): Promise<AiTripPlanResult> => {
  const user = await serverSupabaseUser(event)
  if (!user?.sub) {
    throw createError({
      statusCode: 401,
      statusMessage: 'UNAUTHORIZED',
      message: 'Usuário não autenticado.',
    })
  }

  const config = useRuntimeConfig(event)
  const apiKey = String(config.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY não configurada no servidor.',
    })
  }

  const body = await readBody<PlanTripRequestBody>(event)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  const cleanedPdfBase64 =
    typeof body?.pdfBase64 === 'string' && body.pdfBase64.trim()
      ? stripPdfDataUrlPrefix(body.pdfBase64)
      : ''

  if (cleanedPdfBase64.length > MAX_PDF_BASE64_LENGTH) {
    throw createError({
      statusCode: 413,
      statusMessage: 'PDF_TOO_LARGE',
      message: 'O arquivo PDF excede o limite de 3 MB.',
    })
  }

  const anchors = sanitizeAiAnchors(body?.anchors)

  if (!cleanedPdfBase64 && prompt.length < 8 && anchors.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'INVALID_PROMPT',
      message:
        'Anexe um PDF, informe pontos obrigatórios ou descreva a rota desejada com pelo menos 8 caracteres.',
    })
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: 'PROMPT_TOO_LONG',
      message: 'A descrição da rota excede o limite de 12.000 caracteres.',
    })
  }

  await enforceAiQuota(event, 'assistente')

  const helpLevel: AiTripHelpLevel = sanitizeAiHelpLevel(body?.helpLevel)
  const pdfFileName =
    typeof body?.pdfFileName === 'string' && body.pdfFileName.trim()
      ? body.pdfFileName.trim().slice(0, 120)
      : null

  const vc = body?.vehicleContext
  const diasSolicitados =
    typeof body?.dias === 'number' && Number.isFinite(body.dias) && body.dias >= 1
      ? Math.min(30, Math.round(body.dias))
      : null
  const estilo =
    typeof body?.estilo === 'string' && body.estilo.trim() ? body.estilo.trim().slice(0, 60) : null
  const dataPrevistaInicioInput =
    typeof body?.dataPrevistaInicio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dataPrevistaInicio.trim())
      ? body.dataPrevistaInicio.trim()
      : null
  const todayIso = new Date().toISOString().slice(0, 10)

  const autonomiaSegura =
    typeof vc?.autonomiaSeguraKm === 'number' && Number.isFinite(vc.autonomiaSeguraKm)
      ? Math.round(vc.autonomiaSeguraKm)
      : typeof vc?.autonomySafeKm === 'number' && Number.isFinite(vc.autonomySafeKm)
        ? Math.round(vc.autonomySafeKm)
        : null

  const vehicleLines: string[] = []
  if (vc) {
    if (vc.apelido || vc.marca || vc.modelo) {
      vehicleLines.push(
        `Veículo: ${[vc.apelido, vc.marca, vc.modelo].filter(Boolean).join(' · ')} (${vc.tipo === 'carro' ? 'carro' : 'moto'})`,
      )
    }
    if (typeof vc.capacidadeTanqueLitros === 'number' && Number.isFinite(vc.capacidadeTanqueLitros)) {
      const reservaTxt =
        typeof vc.reservaLitros === 'number' && Number.isFinite(vc.reservaLitros)
          ? ` (reserva ~${vc.reservaLitros} L)`
          : ''
      vehicleLines.push(`Tanque: ${vc.capacidadeTanqueLitros} L${reservaTxt}`)
    }
    if (typeof vc.mediaKmPorL === 'number' && Number.isFinite(vc.mediaKmPorL)) {
      vehicleLines.push(`Média histórica: ${vc.mediaKmPorL.toFixed(1)} km/L`)
    }
    if (autonomiaSegura && autonomiaSegura > 0) {
      vehicleLines.push(`Autonomia segura antes da reserva: ~${autonomiaSegura} km`)
    }
    if (Array.isArray(vc.combustiveisAceitos) && vc.combustiveisAceitos.length > 0) {
      vehicleLines.push(`Combustíveis aceitos: ${vc.combustiveisAceitos.join(', ')}`)
    }
  }

  const systemInstruction = [
    'Você é um planejador especialista em roteiros rodoviários e mototurismo no Brasil para o app Meus Veículos.',
    'Responda SEMPRE em português do Brasil, em JSON estrito seguindo o schema.',
    'REGRA OBRIGATÓRIA DE FIDELIDADE (em todos os níveis):',
    '- Siga RIGOROSAMENTE todas as cidades, datas/dias, paradas, hospedagens, horários, rodovias e instruções presentes no texto e/ou no PDF anexado.',
    '- Nunca renomeie, pule, reordene ou contradiga trechos ou paradas que o usuário já definiu no plano.',
    buildLevelInstructions(helpLevel),
    'Regras estruturais de saída:',
    '- Defina um título claro, origem e destino final.',
    '- km_estimado deve ser SEMPRE a distância total a rodar na viagem (soma dos trechos, ex.: 1570 km). NUNCA use leitura de odômetro final/ODO acumulado do veículo (ex.: 4391 km) em km_estimado.',
    '- km_previsto de cada parada deve ser SEMPRE a distância acumulada crescente desde o km 0 da partida da viagem até aquela parada (incluindo os dias seguintes: Dia 2, Dia 3, Dia 4 continuam somando a partir do km final do dia anterior). NUNCA coloque o km isolado de um trecho nem volte a zerar km_previsto nos dias seguintes.',
    '- Sempre que o texto ou PDF informar horários previstos (ex.: "05h39–06h15", "~12h51") ou horários de funcionamento/expediente (ex.: "Abre 06h–22h", "Aberto 24h", "Fecha na segunda", "Oficina 08h30–18h00"), inclua esses horários no início de observacoes da parada correspondente. Preserve também alertas críticos (ex.: tolerância de revisão, fuso horário, risco de pane seca) nas observacoes gerais da viagem.',
    '- DATAS E HORÁRIOS ESTRUTURADOS: extraia data_prevista_inicio e data_prevista_fim no formato YYYY-MM-DD sempre que informados no texto/PDF ou usando a data de saída fornecida pelo usuário. Para cada parada, preencha data_prevista (YYYY-MM-DD, quando conhecida ou derivável da data de saída + dia_numero - 1) e horario_previsto (texto curto, ex.: "06:00", "08h30–09h15" ou "~12h50", quando informado). Se não houver datas no plano nem data de saída informada, retorne null nesses campos.',
    '- Quando uma parada no plano indicar abastecimento obrigatório ou estratégico (mesmo que também seja restaurante/café), defina tipo como "abastecimento" para que o alerta de autonomia do app contabilize o reabastecimento.',
    '- VÍNCULO / OBRIGATORIEDADE (tipo_vinculo): use "pernoite" para dormidas/hospedagens; "compromisso" para agendamentos com hora marcada (ex.: revisão em concessionária, check-in rígido); "obrigatorio" para pontos de passagem/carimbo obrigatórios (ex.: pontos da Rota Biker ou qualquer local que o usuário exigiu passar); "autonomia" para paradas de abastecimento; "opcional" para mirantes, cafés ou passeios extras sugeridos pela IA.',
    '- HORÁRIOS DINÂMICOS E TERRENO: preencha janela_fecha ("HH:MM" ou null) quando houver horário de fechamento conhecido/citado (ex.: "17:00"); compromisso_ate ("HH:MM" ou null) quando houver horário-limite rígido (ex.: "12:30"); tempo_parada_min (inteiro em minutos ou null — ex.: 0 em saída/chegada/pernoite, 15 abastecimento/foto, 50 almoço); perfil_terreno ("serra" em trechos sinuosos como Rastro da Serpente, "duplicada", "simples", "terra" ou null).',
    '- Distribua as paradas cronologicamente com dia_numero (1, 2, 3...), iniciando com "saida" e terminando com "chegada" quando aplicável.',
    '- Preencha local_busca com cidade/ponto pesquisável no Google Maps e Waze (ex.: "Maringá, PR", "Rota da Serpente, Capão Bonito, SP").',
  ].join('\n\n')

  const anchorLines = anchors.map((a) => {
    const parts = [`- ${a.local} · vínculo obrigatório: ${a.tipo_vinculo}`]
    if (a.dia_numero) {
      parts.push(`Dia ${a.dia_numero}`)
    }
    if (a.horario_limite) {
      parts.push(`limite ${a.horario_limite}`)
    }
    return parts.join(' · ')
  })

  const userMessage = [
    prompt
      ? `Especificações / instruções do usuário:\n${prompt}`
      : cleanedPdfBase64
        ? 'Use integralmente o plano de viagem contido no arquivo PDF anexado.'
        : 'Monte o roteiro ligando todos os pontos obrigatórios / âncoras informados abaixo.',
    anchorLines.length > 0
      ? `PONTOS OBRIGATÓRIOS / ÂNCORAS DEFINIDOS PELO USUÁRIO (NUNCA OMITIR NEM REBAIXAR PARA OPCIONAL):\n${anchorLines.join('\n')}`
      : null,
    cleanedPdfBase64
      ? `Documento PDF anexado${pdfFileName ? ` (${pdfFileName})` : ''}: leia todas as páginas e extraia fielmente o plano de viagem.`
      : null,
    `Data de referência atual: ${todayIso}.`,
    dataPrevistaInicioInput
      ? `Data de saída informada pelo usuário: ${dataPrevistaInicioInput} (use em data_prevista_inicio e derive data_prevista de cada parada/dia).`
      : null,
    diasSolicitados
      ? `Quantidade de dias solicitada: ${diasSolicitados} dia(s) (respeite caso o plano já defina os dias).`
      : 'Duração: respeite os dias do plano fornecido ou defina automaticamente conforme a distância.',
    estilo ? `Preferência de estilo: ${estilo}.` : null,
    vehicleLines.length > 0 ? `Dados do veículo ativo:\n${vehicleLines.join('\n')}` : null,
  ]
    .filter(Boolean)
    .join('\n\n')

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: userMessage },
  ]
  if (cleanedPdfBase64) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: cleanedPdfBase64,
      },
    })
  }

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      titulo: { type: Type.STRING },
      origem: { type: Type.STRING, nullable: true },
      destino: { type: Type.STRING, nullable: true },
      data_prevista_inicio: { type: Type.STRING, nullable: true },
      data_prevista_fim: { type: Type.STRING, nullable: true },
      km_estimado: { type: Type.INTEGER, nullable: true },
      observacoes: { type: Type.STRING, nullable: true },
      paradas: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dia_numero: { type: Type.INTEGER },
            titulo: { type: Type.STRING },
            tipo: {
              type: Type.STRING,
              enum: [
                'saida',
                'abastecimento',
                'descanso',
                'ponto_turistico',
                'pedagio',
                'hospedagem',
                'parada',
                'chegada',
              ],
            },
            data_prevista: { type: Type.STRING, nullable: true },
            horario_previsto: { type: Type.STRING, nullable: true },
            km_previsto: { type: Type.INTEGER, nullable: true },
            local_busca: { type: Type.STRING, nullable: true },
            observacoes: { type: Type.STRING, nullable: true },
            tipo_vinculo: {
              type: Type.STRING,
              nullable: true,
              enum: ['pernoite', 'compromisso', 'obrigatorio', 'autonomia', 'opcional'],
            },
            tempo_parada_min: { type: Type.INTEGER, nullable: true },
            janela_fecha: { type: Type.STRING, nullable: true },
            compromisso_ate: { type: Type.STRING, nullable: true },
            perfil_terreno: {
              type: Type.STRING,
              nullable: true,
              enum: ['duplicada', 'simples', 'serra', 'terra'],
            },
          },
          required: [
            'dia_numero',
            'titulo',
            'tipo',
            'data_prevista',
            'horario_previsto',
            'km_previsto',
            'local_busca',
            'observacoes',
            'tipo_vinculo',
            'tempo_parada_min',
            'janela_fecha',
            'compromisso_ate',
            'perfil_terreno',
          ],
        },
      },
      checklist: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            categoria: {
              type: Type.STRING,
              enum: ['moto_veiculo', 'documentos', 'seguranca', 'bagagem', 'geral'],
            },
            titulo: { type: Type.STRING },
          },
          required: ['categoria', 'titulo'],
        },
      },
    },
    required: [
      'titulo',
      'origem',
      'destino',
      'data_prevista_inicio',
      'data_prevista_fim',
      'km_estimado',
      'observacoes',
      'paradas',
      'checklist',
    ],
  }

  const ai = new GoogleGenAI({ apiKey })
  let lastError: unknown = null

  for (const attempt of PLANNER_MODEL_ATTEMPTS) {
    try {
      const response = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: attempt.model,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction,
            temperature: TEMPERATURE_BY_LEVEL[helpLevel],
            maxOutputTokens: 5000,
            ...(attempt.thinkingConfig ? { thinkingConfig: attempt.thinkingConfig } : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      )

      const rawText = stripJsonCodeFences(response.text || '{}')
      const parsed = JSON.parse(rawText) as unknown
      return sanitizeAiTripPlan(parsed)
    } catch (err) {
      lastError = err
      console.error('[planejar-viagem]', attempt.model, err)
      if (isNonRetryableGeminiAuthError(err)) {
        break
      }
    }
  }

  throw createError({
    statusCode: 502,
    statusMessage: 'AI_TRIP_PLAN_ERROR',
    message: extractReadableGeminiError(lastError),
  })
})
