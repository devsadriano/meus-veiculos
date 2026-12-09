import type { Database, Tables } from '~/types/database.types'

export type ChatConversation = Tables<'chat_conversas'>
export type ChatMessage = Omit<Tables<'chat_mensagens'>, 'ferramentas_usadas'> & {
  ferramentas_usadas: unknown
}

interface AssistantApiResponse {
  conversaId: string
  titulo: string
  userMessage: ChatMessage
  assistantMessage: ChatMessage
  toolsUsed: string[]
}

function isMissingChatSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }
  const obj = err as {
    code?: string
    message?: string
    statusMessage?: string
    data?: { statusMessage?: string; message?: string }
  }
  if (obj.code === '42P01' || obj.code === 'PGRST205') {
    return true
  }
  if (obj.statusMessage === 'CHAT_SCHEMA_MISSING' || obj.data?.statusMessage === 'CHAT_SCHEMA_MISSING') {
    return true
  }
  const msg = `${obj.message ?? ''} ${obj.data?.message ?? ''}`.toLowerCase()
  return (
    (msg.includes('chat_conversas') || msg.includes('chat_mensagens')) &&
    (msg.includes('does not exist') || msg.includes('could not find the table'))
  )
}

function extractReadableError(err: unknown, fallback: string): string {
  const fetchErr = err as {
    data?: { message?: string; statusMessage?: string }
    statusMessage?: string
    message?: string
  }
  return (
    fetchErr?.data?.message ||
    fetchErr?.data?.statusMessage ||
    fetchErr?.statusMessage ||
    fetchErr?.message ||
    fallback
  )
}

export function useAssistantChat() {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()

  const conversations = useState<ChatConversation[]>('assistant-chat:conversations', () => [])
  const activeConversationId = useState<string | null>('assistant-chat:active-id', () => null)
  const messages = useState<ChatMessage[]>('assistant-chat:messages', () => [])
  const loadingConversations = useState<boolean>('assistant-chat:loading-conversations', () => false)
  const loadingMessages = useState<boolean>('assistant-chat:loading-messages', () => false)
  const sending = useState<boolean>('assistant-chat:sending', () => false)
  const error = useState<string | null>('assistant-chat:error', () => null)
  const schemaMissing = useState<boolean>('assistant-chat:schema-missing', () => false)

  const userId = computed(() => user.value?.sub ?? null)

  const activeConversation = computed(() => {
    if (!activeConversationId.value) {
      return null
    }
    return conversations.value.find((c) => c.id === activeConversationId.value) ?? null
  })

  async function fetchConversations(): Promise<ChatConversation[]> {
    const uid = userId.value
    if (!uid) {
      conversations.value = []
      return []
    }

    loadingConversations.value = true
    error.value = null
    try {
      const { data, error: queryError } = await supabase
        .from('chat_conversas')
        .select('*')
        .eq('user_id', uid)
        .order('updated_at', { ascending: false })
        .limit(30)

      if (queryError) {
        throw queryError
      }

      schemaMissing.value = false
      conversations.value = data ?? []
      return conversations.value
    } catch (err) {
      if (isMissingChatSchemaError(err)) {
        schemaMissing.value = true
        error.value =
          'As tabelas do chat ainda não foram criadas no Supabase. Execute a migration 20261209000001_create_assistente_chat.sql.'
      } else {
        error.value = extractReadableError(err, 'Não foi possível carregar o histórico de conversas.')
      }
      return conversations.value
    } finally {
      loadingConversations.value = false
    }
  }

  async function selectConversation(conversaId: string): Promise<ChatMessage[]> {
    const uid = userId.value
    if (!uid || !conversaId) {
      return []
    }

    activeConversationId.value = conversaId
    loadingMessages.value = true
    error.value = null

    try {
      const { data, error: queryError } = await supabase
        .from('chat_mensagens')
        .select('*')
        .eq('conversa_id', conversaId)
        .eq('user_id', uid)
        .order('created_at', { ascending: true })

      if (queryError) {
        throw queryError
      }

      schemaMissing.value = false
      messages.value = data ?? []
      return messages.value
    } catch (err) {
      if (isMissingChatSchemaError(err)) {
        schemaMissing.value = true
      }
      error.value = extractReadableError(err, 'Não foi possível carregar as mensagens da conversa.')
      return messages.value
    } finally {
      loadingMessages.value = false
    }
  }

  function startNewConversation() {
    activeConversationId.value = null
    messages.value = []
    error.value = null
  }

  async function sendMessage(text: string, activeVehicleId: string | null): Promise<boolean> {
    const trimmed = text.trim()
    const uid = userId.value
    if (!trimmed || !uid || sending.value) {
      return false
    }

    sending.value = true
    error.value = null

    const optimisticId = `optimistic-${Date.now()}`
    const optimisticMsg: ChatMessage = {
      id: optimisticId,
      conversa_id: activeConversationId.value ?? 'pending',
      user_id: uid,
      role: 'user',
      conteudo: trimmed,
      ferramentas_usadas: null,
      created_at: new Date().toISOString(),
    }
    messages.value = [...messages.value, optimisticMsg]

    try {
      const timeZone =
        import.meta.client && typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : 'America/Sao_Paulo'

      const res = await $fetch<AssistantApiResponse>('/api/assistente-ia', {
        method: 'POST',
        body: {
          conversaId: activeConversationId.value,
          message: trimmed,
          activeVehicleId,
          timeZone,
        },
      })

      schemaMissing.value = false
      activeConversationId.value = res.conversaId

      const withoutOptimistic = messages.value.filter((m) => m.id !== optimisticId)
      messages.value = [...withoutOptimistic, res.userMessage, res.assistantMessage]

      const nowIso = res.assistantMessage.created_at || new Date().toISOString()
      const existing = conversations.value.find((c) => c.id === res.conversaId)
      const updatedConversation: ChatConversation = existing
        ? { ...existing, updated_at: nowIso }
        : {
            id: res.conversaId,
            user_id: uid,
            veiculo_id: activeVehicleId,
            titulo: res.titulo,
            created_at: res.userMessage.created_at,
            updated_at: nowIso,
          }

      conversations.value = [
        updatedConversation,
        ...conversations.value.filter((c) => c.id !== res.conversaId),
      ]
      return true
    } catch (err) {
      messages.value = messages.value.filter((m) => m.id !== optimisticId)
      if (isMissingChatSchemaError(err)) {
        schemaMissing.value = true
      }
      error.value = extractReadableError(err, 'Não foi possível enviar a mensagem ao Assistente IA.')
      return false
    } finally {
      sending.value = false
    }
  }

  async function deleteConversation(conversaId: string): Promise<void> {
    const uid = userId.value
    if (!uid || !conversaId) {
      return
    }

    error.value = null
    try {
      const { error: delError } = await supabase
        .from('chat_conversas')
        .delete()
        .eq('id', conversaId)
        .eq('user_id', uid)

      if (delError) {
        throw delError
      }

      conversations.value = conversations.value.filter((c) => c.id !== conversaId)
      if (activeConversationId.value === conversaId) {
        startNewConversation()
      }
    } catch (err) {
      error.value = extractReadableError(err, 'Não foi possível excluir a conversa.')
    }
  }

  return {
    conversations: readonly(conversations),
    activeConversationId: readonly(activeConversationId),
    activeConversation,
    messages: readonly(messages),
    loadingConversations: readonly(loadingConversations),
    loadingMessages: readonly(loadingMessages),
    sending: readonly(sending),
    error: readonly(error),
    schemaMissing: readonly(schemaMissing),
    fetchConversations,
    selectConversation,
    startNewConversation,
    sendMessage,
    deleteConversation,
  }
}

