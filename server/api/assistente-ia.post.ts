import { GoogleGenAI, type Content } from '@google/genai'
import { serverSupabaseClient, serverSupabaseUser } from '#supabase/server'
import type { Database, Tables } from '~/types/database.types'
import {
  ASSISTANT_TOOL_DECLARATIONS,
  executeAssistantTool,
  type AssistantDataContext,
} from '../utils/assistantTools'
import {
  callGeminiWithRetry,
  enforceAiQuota,
  isNonRetryableGeminiAuthError,
} from '../utils/geminiGuard'

interface AssistantRequestBody {
  conversaId?: string | null
  message?: string
  activeVehicleId?: string | null
  timeZone?: string | null
}

interface GeminiModelAttempt {
  model: string
  thinkingConfig?: { thinkingBudget: number }
}

const ASSISTANT_MODEL_ATTEMPTS: GeminiModelAttempt[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-3.5-flash', thinkingConfig: { thinkingBudget: 0 } },
]

const MAX_MESSAGE_LENGTH = 2000
const MAX_HISTORY_MESSAGES = 12
const MAX_TOOL_ROUNDS = 4

function buildConversationTitle(message: string): string {
  const normalized = message.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return 'Nova conversa'
  }
  if (normalized.length <= 55) {
    return normalized
  }
  return `${normalized.slice(0, 52).trimEnd()}...`
}

function isMissingChatTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }
  const obj = err as { code?: string; message?: string; details?: string }
  if (obj.code === '42P01' || obj.code === 'PGRST205') {
    return true
  }
  const text = `${obj.message ?? ''} ${obj.details ?? ''}`.toLowerCase()
  return (
    (text.includes('chat_conversas') || text.includes('chat_mensagens')) &&
    (text.includes('does not exist') || text.includes('could not find the table'))
  )
}

function throwIfMissingChatSchema(err: unknown): never {
  if (isMissingChatTableError(err)) {
    throw createError({
      statusCode: 503,
      statusMessage: 'CHAT_SCHEMA_MISSING',
      message:
        'As tabelas do chat ainda não foram criadas no Supabase. Execute a migration 20261209000001_create_assistente_chat.sql no SQL Editor.',
    })
  }
  throw err
}

function extractReadableGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Falha ao consultar o Assistente IA.'
  let msg = raw.trim()

  try {
    const parsed = JSON.parse(msg) as { error?: { message?: string } }
    if (parsed?.error?.message) {
      msg = parsed.error.message.trim()
    }
  } catch {
    // Mantém mensagem bruta quando não é JSON
  }

  const lower = msg.toLowerCase()
  if (lower.includes('api key not valid') || lower.includes('permission denied')) {
    return 'Chave da API Gemini inválida ou sem permissão.'
  }
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'Limite temporário da API Gemini atingido. Tente novamente em instantes.'
  }
  if (lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return 'Serviço Gemini temporariamente sobrecarregado. Tente novamente em instantes.'
  }

  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg
}

export default defineEventHandler(async (event) => {
  const user = await serverSupabaseUser(event)
  const uid = user?.sub
  if (!uid) {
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

  const body = await readBody<AssistantRequestBody>(event)
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: 'INVALID_MESSAGE',
      message: `Envie uma mensagem entre 1 e ${MAX_MESSAGE_LENGTH} caracteres.`,
    })
  }

  await enforceAiQuota(event, 'assistente')

  const requestedConversationId =
    typeof body?.conversaId === 'string' && body.conversaId.trim() ? body.conversaId.trim() : null
  const activeVehicleId =
    typeof body?.activeVehicleId === 'string' && body.activeVehicleId.trim()
      ? body.activeVehicleId.trim()
      : null
  let userTimeZone = 'America/Sao_Paulo'
  if (typeof body?.timeZone === 'string' && body.timeZone.trim()) {
    try {
      new Intl.DateTimeFormat('pt-BR', { timeZone: body.timeZone.trim() })
      userTimeZone = body.timeZone.trim()
    } catch {
      userTimeZone = 'America/Sao_Paulo'
    }
  }

  const supabase = await serverSupabaseClient<Database>(event)

  let conversation: Tables<'chat_conversas'> | null = null
  let priorMessages: Tables<'chat_mensagens'>[] = []

  if (requestedConversationId) {
    const { data: existingConv, error: convErr } = await supabase
      .from('chat_conversas')
      .select('*')
      .eq('id', requestedConversationId)
      .eq('user_id', uid)
      .maybeSingle()

    if (convErr) {
      throwIfMissingChatSchema(convErr)
    }
    if (!existingConv) {
      throw createError({
        statusCode: 404,
        statusMessage: 'CONVERSATION_NOT_FOUND',
        message: 'Conversa não encontrada.',
      })
    }
    conversation = existingConv

    const { data: historyRows, error: historyErr } = await supabase
      .from('chat_mensagens')
      .select('*')
      .eq('conversa_id', existingConv.id)
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(MAX_HISTORY_MESSAGES)

    if (historyErr) {
      throwIfMissingChatSchema(historyErr)
    }
    priorMessages = (historyRows ?? []).slice().reverse()
  } else {
    const { data: createdConv, error: createConvErr } = await supabase
      .from('chat_conversas')
      .insert({
        user_id: uid,
        veiculo_id: activeVehicleId,
        titulo: buildConversationTitle(message),
      })
      .select('*')
      .single()

    if (createConvErr || !createdConv) {
      if (createConvErr) {
        throwIfMissingChatSchema(createConvErr)
      }
      throw createError({
        statusCode: 500,
        statusMessage: 'CONVERSATION_CREATE_FAILED',
        message: 'Não foi possível criar a conversa.',
      })
    }
    conversation = createdConv
  }

  const { data: savedUserMsg, error: saveUserErr } = await supabase
    .from('chat_mensagens')
    .insert({
      conversa_id: conversation.id,
      user_id: uid,
      role: 'user',
      conteudo: message,
    })
    .select('*')
    .single()

  if (saveUserErr || !savedUserMsg) {
    if (saveUserErr) {
      throwIfMissingChatSchema(saveUserErr)
    }
    throw createError({
      statusCode: 500,
      statusMessage: 'MESSAGE_SAVE_FAILED',
      message: 'Não foi possível salvar sua mensagem.',
    })
  }

  const [
    vehiclesRes,
    entriesRes,
    tripsRes,
    stopsRes,
    expensesRes,
    maintPlansRes,
    maintRes,
    componentsRes,
    documentsRes,
  ] = await Promise.all([
    supabase
      .from('veiculos')
      .select('*')
      .eq('user_id', uid)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('abastecimentos')
      .select(
        'id, veiculo_id, viagem_id, data_hora, odo_km, litros, preco_litro, valor_pago, tanque_cheio, tipo_combustivel, falta_painel, posto_nome, observacoes, pressao_dianteiro_psi, pressao_traseiro_psi, bateria_volts, avg_painel, foto_bomba_url, foto_painel_url, sync_status, created_at',
      )
      .eq('user_id', uid)
      .order('data_hora', { ascending: true })
      .order('odo_km', { ascending: true, nullsFirst: false }),
    supabase
      .from('viagens')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false }),
    supabase
      .from('paradas_viagem')
      .select('*')
      .eq('user_id', uid)
      .order('dia_numero', { ascending: true })
      .order('ordem', { ascending: true }),
    supabase
      .from('gastos_viagem')
      .select('*')
      .eq('user_id', uid)
      .order('data_hora', { ascending: false }),
    supabase
      .from('planos_manutencao')
      .select('*')
      .eq('user_id', uid)
      .order('ordem', { ascending: true }),
    supabase
      .from('manutencoes')
      .select('*')
      .eq('user_id', uid)
      .order('data_realizacao', { ascending: false })
      .order('odo_km', { ascending: false }),
    supabase
      .from('componentes_veiculo')
      .select('*')
      .eq('user_id', uid)
      .order('status', { ascending: true })
      .order('data_instalacao', { ascending: false }),
    supabase
      .from('documentos_veiculo')
      .select('*')
      .eq('user_id', uid)
      .order('data_vencimento', { ascending: true, nullsFirst: false }),
  ])

  if (vehiclesRes.error) {
    throw vehiclesRes.error
  }
  if (entriesRes.error) {
    throw entriesRes.error
  }

  const ctx: AssistantDataContext = {
    vehicles: vehiclesRes.data ?? [],
    entries: entriesRes.data ?? [],
    trips: tripsRes.error ? [] : (tripsRes.data ?? []),
    tripStops: stopsRes.error ? [] : (stopsRes.data ?? []),
    tripExpenses: expensesRes.error ? [] : (expensesRes.data ?? []),
    maintenancePlans: maintPlansRes.error ? [] : (maintPlansRes.data ?? []),
    maintenances: maintRes.error ? [] : (maintRes.data ?? []),
    vehicleComponents: componentsRes.error ? [] : (componentsRes.data ?? []),
    vehicleDocuments: documentsRes.error ? [] : (documentsRes.data ?? []),
    activeVehicleId: activeVehicleId ?? conversation.veiculo_id,
    timeZone: userTimeZone,
  }

  const activeVehicle =
    ctx.vehicles.find((v) => v.id === ctx.activeVehicleId) ??
    ctx.vehicles.find((v) => v.is_default) ??
    ctx.vehicles[0] ??
    null

  const todayPtBr = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeZone: userTimeZone,
  }).format(new Date())

  const systemInstruction = [
    'Você é o Assistente IA do aplicativo Meus Veículos (diário de bordo multi-veículo).',
    `Data atual: ${todayPtBr}.`,
    activeVehicle
      ? `Veículo ativo selecionado no momento: ${activeVehicle.apelido} (${activeVehicle.marca} ${activeVehicle.modelo}).`
      : 'O usuário ainda não possui veículos cadastrados na Garagem.',
    'Regras obrigatórias:',
    '1. Responda sempre em português do Brasil, com texto claro, direto e agradável de ler no celular.',
    '2. SEMPRE consulte as ferramentas disponíveis antes de afirmar qualquer número, média, custo, distância, preço, posto ou comparação. Nunca invente valores nem refaça contas de cabeça.',
    '3. Use exatamente os valores calculados pelas ferramentas (que já tratam tanque parcial e falta de painel). Formate no padrão brasileiro (ex.: R$ 143,72, 21,45 km/L, 1.506 km).',
    '4. Quando o usuário pedir um relatório ou média, organize com: título curto, números principais em lista objetiva e uma leitura prática (comparando com a média geral, variação de preço ou destaque de posto/combustível quando houver).',
    '5. Se houver registros pendentes por falta de painel ou parciais, mencione brevemente.',
  ].join('\n')

  const baseContents: Content[] = [
    ...priorMessages.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.conteudo }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ]

  const ai = new GoogleGenAI({ apiKey })
  let replyText = ''
  let usedToolsForReply: string[] = []
  let lastError: unknown = null

  for (const attempt of ASSISTANT_MODEL_ATTEMPTS) {
    try {
      const contents: Content[] = baseContents.map((item) => ({
        role: item.role,
        parts: item.parts ? [...item.parts] : [],
      }))
      const toolsUsed = new Set<string>()
      let resolvedText = ''

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              temperature: 0.2,
              maxOutputTokens: 1200,
              ...(attempt.thinkingConfig ? { thinkingConfig: attempt.thinkingConfig } : {}),
              tools: [{ functionDeclarations: ASSISTANT_TOOL_DECLARATIONS }],
            },
          }),
        )

        const functionCalls = response.functionCalls
        const candidateContent = response.candidates?.[0]?.content

        if (functionCalls && functionCalls.length > 0 && candidateContent) {
          // Preserva candidate.content inteiro (inclui thoughtSignature exigido pelo Gemini 3.5)
          contents.push(candidateContent)

          const functionResponseParts = functionCalls.map((fc) => {
            const toolName = fc.name ?? ''
            if (toolName) {
              toolsUsed.add(toolName)
            }
            const toolArgs =
              fc.args && typeof fc.args === 'object' ? (fc.args as Record<string, unknown>) : {}
            const toolResult = executeAssistantTool(toolName, toolArgs, ctx)
            return {
              functionResponse: {
                ...(fc.id ? { id: fc.id } : {}),
                name: toolName,
                response: toolResult,
              },
            }
          })

          contents.push({
            role: 'user',
            parts: functionResponseParts,
          })
          continue
        }

        resolvedText = response.text?.trim() || ''
        break
      }

      if (!resolvedText) {
        const fallbackResponse = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              temperature: 0.2,
              maxOutputTokens: 1200,
              ...(attempt.thinkingConfig ? { thinkingConfig: attempt.thinkingConfig } : {}),
            },
          }),
        )
        resolvedText = fallbackResponse.text?.trim() || ''
      }

      if (!resolvedText) {
        throw new Error('O modelo retornou uma resposta vazia.')
      }

      replyText = resolvedText
      usedToolsForReply = Array.from(toolsUsed)
      break
    } catch (err) {
      lastError = err
      console.error('[assistente-ia]', attempt.model, err)
      if (isNonRetryableGeminiAuthError(err)) {
        break
      }
    }
  }

  if (!replyText) {
    throw createError({
      statusCode: 502,
      statusMessage: 'ASSISTANT_UPSTREAM_ERROR',
      message: extractReadableGeminiError(lastError),
    })
  }

  const { data: savedAssistantMsg, error: saveAssistantErr } = await supabase
    .from('chat_mensagens')
    .insert({
      conversa_id: conversation.id,
      user_id: uid,
      role: 'assistant',
      conteudo: replyText,
      ferramentas_usadas: usedToolsForReply,
    })
    .select('*')
    .single()

  if (saveAssistantErr || !savedAssistantMsg) {
    if (saveAssistantErr) {
      throwIfMissingChatSchema(saveAssistantErr)
    }
    throw createError({
      statusCode: 500,
      statusMessage: 'ASSISTANT_SAVE_FAILED',
      message: 'Resposta gerada, mas não foi possível salvar no histórico.',
    })
  }

  await supabase
    .from('chat_conversas')
    .update({
      updated_at: new Date().toISOString(),
      ...(activeVehicleId && !conversation.veiculo_id ? { veiculo_id: activeVehicleId } : {}),
    })
    .eq('id', conversation.id)
    .eq('user_id', uid)

  return {
    conversaId: conversation.id,
    titulo: conversation.titulo,
    userMessage: savedUserMsg,
    assistantMessage: savedAssistantMsg,
    toolsUsed: usedToolsForReply,
  }
})

