<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  History,
  LoaderCircle,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-vue-next'

const { activeVehicle, vehicles } = useActiveVehicle()
const { isOnline } = useNetworkStatus()
const {
  conversations,
  activeConversationId,
  messages,
  loadingConversations,
  loadingMessages,
  sending,
  error,
  schemaMissing,
  fetchConversations,
  selectConversation,
  startNewConversation,
  sendMessage,
  deleteConversation,
} = useAssistantChat()

const promptText = ref('')
const showHistory = ref(false)
const confirmDeleteConvId = ref<string | null>(null)
const messagesEndRef = ref<HTMLDivElement | null>(null)

const TOOL_LABELS: Record<string, string> = {
  listar_veiculos_garagem: 'Garagem',
  analisar_ultimos_abastecimentos: 'Últimos abastecimentos',
  analisar_periodo_ou_resumo: 'Resumo por período',
  comparar_postos_e_combustiveis: 'Postos e combustíveis',
  comparar_veiculos: 'Comparativo de veículos',
}

const quickPrompts = computed(() => {
  const base = [
    'Faça uma média dos últimos 3 abastecimentos e me dê um relatório',
    'Qual posto está valendo mais a pena?',
    'Compare os tipos de combustível',
    'Resumo dos últimos 30 dias',
  ]
  if (vehicles.value.length > 1) {
    base.push('Compare todos os veículos da Garagem')
  }
  return base
})

onMounted(() => {
  void fetchConversations()
})

watch(
  () => messages.value.length,
  () => {
    void nextTick(() => {
      messagesEndRef.value?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    })
  },
)

function formatToolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name
}

function getMessageTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.filter((item): item is string => typeof item === 'string' && item.length > 0)
}

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatInlineMarkdown(escapedLine: string): string {
  return escapedLine
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold text-slate-50">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-950 text-cyan-300 text-xs">$1</code>')
}

function renderSafeMarkdown(raw: string): string {
  const escaped = escapeHtml(raw)
  const lines = escaped.split(/\r?\n/)
  const htmlParts: string[] = []
  let inList = false

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>')
      inList = false
    }
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      closeList()
      htmlParts.push('<div class="h-2"></div>')
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch && headingMatch[2]) {
      closeList()
      htmlParts.push(
        `<p class="font-extrabold text-cyan-300 text-sm pt-1">${formatInlineMarkdown(headingMatch[2])}</p>`,
      )
      continue
    }

    const listMatch = trimmed.match(/^[-*•]\s+(.+)$/)
    if (listMatch && listMatch[1]) {
      if (!inList) {
        htmlParts.push('<ul class="list-disc pl-4 space-y-1">')
        inList = true
      }
      htmlParts.push(`<li>${formatInlineMarkdown(listMatch[1])}</li>`)
      continue
    }

    closeList()
    htmlParts.push(`<p class="leading-relaxed">${formatInlineMarkdown(trimmed)}</p>`)
  }

  closeList()
  return htmlParts.join('')
}

async function handleSend(overrideText?: string) {
  const text = (overrideText ?? promptText.value).trim()
  if (!text || sending.value || !isOnline.value) {
    return
  }

  if (!overrideText) {
    promptText.value = ''
  }

  const ok = await sendMessage(text, activeVehicle.value?.id ?? null)
  if (!ok && !overrideText) {
    promptText.value = text
  }
}

function handleTextareaKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void handleSend()
  }
}

async function handleSelectConversation(id: string) {
  showHistory.value = false
  confirmDeleteConvId.value = null
  await selectConversation(id)
}

function handleNewConversation() {
  showHistory.value = false
  confirmDeleteConvId.value = null
  startNewConversation()
}
</script>

<template>
  <div class="flex flex-col gap-3 pb-2">
    <!-- Cabeçalho da página -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <NuxtLink
          to="/"
          class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
          aria-label="Voltar para Abastecer"
        >
          <ArrowLeft class="w-5 h-5" />
        </NuxtLink>
        <div class="min-w-0">
          <h1 class="text-lg font-extrabold text-slate-50 truncate flex items-center gap-1.5">
            <Sparkles class="w-4 h-4 text-cyan-400 shrink-0" />
            Assistente IA
          </h1>
          <p class="text-xs text-slate-400 truncate">
            {{
              activeVehicle
                ? `Contexto: ${activeVehicle.apelido} · ${activeVehicle.marca} ${activeVehicle.modelo}`
                : 'Análise inteligente dos seus abastecimentos'
            }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          class="min-h-11 px-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition"
          aria-label="Nova conversa"
          @click="handleNewConversation"
        >
          <MessageSquarePlus class="w-4 h-4 text-cyan-400" />
          <span class="hidden sm:inline">Nova</span>
        </button>

        <button
          type="button"
          class="lg:hidden min-h-11 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition"
          :class="
            showHistory
              ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
              : 'bg-slate-900 border-slate-700 hover:border-cyan-400/60 text-slate-200'
          "
          aria-label="Histórico de conversas"
          @click="showHistory = !showHistory"
        >
          <History class="w-4 h-4" />
          <span class="tabular-nums">{{ conversations.length }}</span>
        </button>
      </div>
    </div>

    <!-- Banner offline -->
    <div
      v-if="!isOnline"
      class="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2"
    >
      <WifiOff class="w-4 h-4 shrink-0 text-amber-300" />
      <span>Você está offline. Conecte-se para enviar novas perguntas ao Assistente IA.</span>
    </div>

    <!-- Banner se migration ainda não foi aplicada no Supabase -->
    <div
      v-if="schemaMissing"
      class="rounded-xl bg-amber-500/15 border border-amber-500/50 px-3.5 py-3 text-xs text-amber-100 space-y-1"
    >
      <p class="font-bold text-amber-300 flex items-center gap-1.5">
        <AlertTriangle class="w-4 h-4 shrink-0" />
        Configuração pendente no Supabase
      </p>
      <p class="leading-relaxed">
        Execute a migration <code class="text-cyan-300">supabase/migrations/20261209000001_create_assistente_chat.sql</code> no SQL Editor do Supabase para salvar o histórico de conversas.
      </p>
    </div>

    <!-- Layout dividido no Desktop (Histórico fixo à esquerda + Chat à direita) -->
    <div class="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
      <!-- Painel de histórico salvo no Supabase -->
      <section
        :class="showHistory ? 'block' : 'hidden lg:block'"
        class="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20 rounded-2xl bg-slate-900 border border-slate-700 p-3.5 space-y-2.5"
      >
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-300">
            Conversas salvas ({{ conversations.length }})
          </h2>
          <button
            type="button"
            class="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-100"
            aria-label="Fechar histórico"
            @click="showHistory = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div v-if="loadingConversations" class="space-y-2">
          <div class="h-12 rounded-xl bg-slate-950 border border-slate-800 animate-pulse" />
          <div class="h-12 rounded-xl bg-slate-950 border border-slate-800 animate-pulse" />
        </div>

        <p v-else-if="conversations.length === 0" class="text-xs text-slate-400 py-2">
          Nenhuma conversa salva ainda. Envie uma pergunta ao lado para começar.
        </p>

        <ul v-else class="space-y-1.5 max-h-60 lg:max-h-[calc(100dvh-14rem)] overflow-y-auto">
          <li
            v-for="conv in conversations"
            :key="conv.id"
            class="rounded-xl border p-2 flex items-center justify-between gap-2 transition"
            :class="
              activeConversationId === conv.id
                ? 'bg-cyan-500/10 border-cyan-400/70'
                : 'bg-slate-950 border-slate-800'
            "
          >
            <button
              type="button"
              class="flex-1 min-w-0 text-left px-1 py-1"
              @click="handleSelectConversation(conv.id)"
            >
              <p class="text-xs font-bold text-slate-100 truncate">
                {{ conv.titulo }}
              </p>
              <p class="text-[11px] text-slate-400 tabular-nums">
                {{ formatDateTime(conv.updated_at) }}
              </p>
            </button>

            <div class="flex items-center gap-1 shrink-0">
              <button
                v-if="confirmDeleteConvId === conv.id"
                type="button"
                class="min-h-9 px-2.5 rounded-lg bg-red-500 text-slate-950 text-[11px] font-extrabold"
                @click="deleteConversation(conv.id); confirmDeleteConvId = null"
              >
                Excluir
              </button>
              <button
                type="button"
                class="min-h-9 min-w-9 rounded-lg text-slate-400 hover:text-red-400 flex items-center justify-center"
                aria-label="Excluir conversa"
                @click="confirmDeleteConvId = confirmDeleteConvId === conv.id ? null : conv.id"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- Área principal do chat -->
      <div class="lg:col-span-8 xl:col-span-9 flex flex-col gap-3 min-w-0">
        <!-- Carregando mensagens da conversa selecionada -->
        <div v-if="loadingMessages" class="space-y-3 py-4">
          <div class="h-14 w-3/4 ml-auto rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
          <div class="h-32 w-5/6 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
        </div>

        <!-- Estado inicial com sugestões rápidas -->
        <section
          v-else-if="messages.length === 0"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4"
        >
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Sparkles class="w-5 h-5 text-cyan-400" />
            </div>
            <div class="space-y-1">
              <h2 class="text-sm font-extrabold text-slate-50">
                O que você quer analisar hoje?
              </h2>
              <p class="text-xs text-slate-300 leading-relaxed">
                Eu consulto os cálculos reais do app (inclusive tanques parciais e falta de painel) e monto um relatório direto para você.
              </p>
            </div>
          </div>

          <div class="space-y-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Atalhos em 1 toque
            </p>
            <div class="flex flex-col gap-2 lg:grid lg:grid-cols-2">
              <button
                v-for="suggestion in quickPrompts"
                :key="suggestion"
                type="button"
                :disabled="!isOnline || sending"
                class="min-h-11 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-400/70 active:scale-[0.99] text-left text-xs font-semibold text-slate-200 transition disabled:opacity-45"
                @click="handleSend(suggestion)"
              >
                {{ suggestion }}
              </button>
            </div>
          </div>
        </section>

        <!-- Lista de mensagens do chat -->
        <section v-else class="space-y-3">
          <article
            v-for="msg in messages"
            :key="msg.id"
            class="flex flex-col"
            :class="msg.role === 'user' ? 'items-end' : 'items-start'"
          >
            <div
              class="max-w-[92%] lg:max-w-[82%] rounded-2xl px-3.5 py-3 text-sm space-y-1.5"
              :class="
                msg.role === 'user'
                  ? 'bg-cyan-400 text-slate-950 font-semibold rounded-br-sm'
                  : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-sm'
              "
            >
              <p v-if="msg.role === 'user'" class="whitespace-pre-wrap leading-relaxed">
                {{ msg.conteudo }}
              </p>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div v-else class="space-y-1 text-sm" v-html="renderSafeMarkdown(msg.conteudo)" />

              <div
                v-if="msg.role === 'assistant' && getMessageTools(msg.ferramentas_usadas).length > 0"
                class="pt-1.5 border-t border-slate-800/80 flex flex-wrap gap-1"
              >
                <span
                  v-for="toolName in getMessageTools(msg.ferramentas_usadas)"
                  :key="toolName"
                  class="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-semibold text-cyan-300"
                >
                  {{ formatToolLabel(toolName) }}
                </span>
              </div>
            </div>

            <span class="mt-1 px-1 text-[10px] text-slate-500 tabular-nums">
              {{ formatDateTime(msg.created_at) }}
            </span>
          </article>

          <!-- Indicador de processamento -->
          <div
            v-if="sending"
            class="max-w-[85%] rounded-2xl rounded-bl-sm bg-slate-900 border border-slate-800 px-3.5 py-3 text-xs text-cyan-300 font-semibold flex items-center gap-2"
          >
            <LoaderCircle class="w-4 h-4 animate-spin shrink-0" />
            <span>Calculando dados e montando relatório...</span>
          </div>
        </section>

        <!-- Mensagem de erro -->
        <div
          v-if="error && !schemaMissing"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 space-y-1.5"
        >
          <p>{{ error }}</p>
          <NuxtLink
            v-if="error.toLowerCase().includes('limite diário')"
            to="/apoiar"
            class="inline-flex items-center gap-1 font-extrabold text-amber-300 hover:text-amber-200 underline"
          >
            Apoiar o projeto e liberar Plano Pro (40 OCR / 60 Chat) →
          </NuxtLink>
        </div>

        <!-- Barra de envio -->
        <form
          class="sticky bottom-20 lg:bottom-4 z-20 rounded-2xl bg-slate-900/95 backdrop-blur border border-slate-700 p-2 flex items-end gap-2 shadow-xl"
          @submit.prevent="handleSend()"
        >
          <textarea
            v-model="promptText"
            rows="1"
            maxlength="2000"
            :disabled="!isOnline || sending"
            placeholder="Pergunte sobre média, gastos, postos..."
            class="flex-1 min-h-12 max-h-28 px-3 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 resize-none disabled:opacity-50"
            @keydown="handleTextareaKeydown"
          />
          <button
            type="submit"
            :disabled="!isOnline || sending || !promptText.trim()"
            class="min-h-12 min-w-12 px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold flex items-center justify-center transition disabled:opacity-40 shrink-0"
            aria-label="Enviar pergunta"
          >
            <LoaderCircle v-if="sending" class="w-5 h-5 animate-spin" />
            <Send v-else class="w-5 h-5" />
          </button>
        </form>

        <div ref="messagesEndRef" />
      </div>
    </div>
  </div>
</template>

