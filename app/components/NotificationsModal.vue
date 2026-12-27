<script setup lang="ts">
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCheck,
  Clock,
  LoaderCircle,
  RefreshCw,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-vue-next'
import type { NotificationPreferences, UserNotification } from '~/utils/pushNotifications'

const isOpen = defineModel<boolean>({ required: true })

const {
  isSupported,
  needsIosInstall,
  permission,
  isSubscribed,
  activeDevices,
  loading,
  testing,
  errorMessage,
  preferences,
  notifications,
  unreadCount,
  loadingNotifications,
  initPushState,
  fetchPreferences,
  fetchNotifications,
  markAsRead,
  markAllAsRead,
  subscribe,
  unsubscribe,
  updatePreferences,
  sendTestNotification,
} = usePushNotifications()

const { isOnline } = useNetworkStatus()

const activeTab = ref<'recentes' | 'config'>('recentes')
const feedbackMsg = ref<string | null>(null)
const localError = ref<string | null>(null)

const antecedenciaKmInput = ref(500)
const antecedenciaDocsInput = ref(30)
const horarioPreferidoInput = ref(8)
const savingCustom = ref(false)

type PrefToggleKey = keyof Pick<
  NotificationPreferences,
  | 'push_enabled'
  | 'rotinas_periodicas'
  | 'manutencao_planos'
  | 'componentes_pneus'
  | 'documentos_vencimentos'
  | 'viagens_lembretes'
>

const categoryItems: ReadonlyArray<{
  key: PrefToggleKey
  title: string
  description: string
}> = [
  {
    key: 'rotinas_periodicas',
    title: 'Rotinas Periódicas (por dias)',
    description: 'Calibragem de pneus, água/arrefecimento, corrente e conferência de nível de óleo.',
  },
  {
    key: 'manutencao_planos',
    title: 'Manutenção & Troca de Óleo',
    description: 'Avisos por quilometragem e prazo de revisões de garantia, filtros e velas.',
  },
  {
    key: 'componentes_pneus',
    title: 'Pneus, Bateria & Peças',
    description: 'Vida útil de pneus (TWI/km/validade), bateria baixa no painel (<12V) e pastilhas.',
  },
  {
    key: 'documentos_vencimentos',
    title: 'Seguro, IPVA, CRLV & CNH',
    description: 'Alertas antes do vencimento, faltando 7 dias e no dia do vencimento.',
  },
  {
    key: 'viagens_lembretes',
    title: 'Lembretes de Viagem (Saída & Checklist)',
    description: 'Aviso 1 dia antes para revisar o checklist e no dia da saída da viagem.',
  },
]

const hourOptions = Array.from({ length: 17 }, (_, i) => i + 6)

watch(
  isOpen,
  async (open) => {
    if (!open) {
      return
    }
    feedbackMsg.value = null
    localError.value = null
    await initPushState()
    if (isOnline.value) {
      await Promise.all([fetchPreferences(), fetchNotifications()])
    }
    antecedenciaKmInput.value = preferences.value.antecedencia_km || 500
    antecedenciaDocsInput.value = preferences.value.antecedencia_docs_dias || 30
    horarioPreferidoInput.value = preferences.value.horario_preferido ?? 8
    activeTab.value = unreadCount.value > 0 || isSubscribed.value ? 'recentes' : 'config'
  },
  { immediate: true },
)

watch(
  () => preferences.value,
  (pref) => {
    antecedenciaKmInput.value = pref.antecedencia_km || 500
    antecedenciaDocsInput.value = pref.antecedencia_docs_dias || 30
    horarioPreferidoInput.value = pref.horario_preferido ?? 8
  },
  { deep: true },
)

function formatRelativeTime(iso: string): string {
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (diffSec < 60) {
    return 'agora'
  }
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) {
    return `há ${diffMin} min`
  }
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) {
    return `há ${diffHours}h`
  }
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function openNotification(item: UserNotification) {
  if (!item.read_at) {
    await markAsRead(item.id)
  }
  isOpen.value = false
  await navigateTo(item.url || '/garagem?tab=manutencao')
}

async function handleToggleSubscription() {
  feedbackMsg.value = null
  localError.value = null

  if (isSubscribed.value) {
    const res = await unsubscribe()
    if (res.success) {
      feedbackMsg.value = 'Notificações push desativadas neste aparelho.'
    } else if (res.message) {
      localError.value = res.message
    }
    return
  }

  const res = await subscribe()
  if (res.success) {
    feedbackMsg.value = 'Notificações ativadas neste aparelho!'
  } else if (res.message) {
    localError.value = res.message
  }
}

async function handleTogglePref(key: PrefToggleKey, value: boolean) {
  feedbackMsg.value = null
  localError.value = null
  const ok = await updatePreferences({ [key]: value })
  if (ok) {
    feedbackMsg.value = 'Preferência atualizada.'
  } else {
    localError.value = 'Erro ao salvar preferência.'
  }
}

async function handleSaveCustomThresholds() {
  feedbackMsg.value = null
  localError.value = null
  savingCustom.value = true
  try {
    const km = Math.min(5000, Math.max(50, Math.round(Number(antecedenciaKmInput.value) || 500)))
    const days = Math.min(90, Math.max(1, Math.round(Number(antecedenciaDocsInput.value) || 30)))
    const hour = Math.min(23, Math.max(0, Math.round(Number(horarioPreferidoInput.value) || 8)))
    const ok = await updatePreferences({
      antecedencia_km: km,
      antecedencia_docs_dias: days,
      horario_preferido: hour,
    })
    if (ok) {
      antecedenciaKmInput.value = km
      antecedenciaDocsInput.value = days
      horarioPreferidoInput.value = hour
      feedbackMsg.value = 'Regras personalizadas salvas!'
    } else {
      localError.value = 'Não foi possível salvar suas regras.'
    }
  } finally {
    savingCustom.value = false
  }
}

async function handleTestPush() {
  feedbackMsg.value = null
  localError.value = null
  const res = await sendTestNotification()
  if (res.success) {
    feedbackMsg.value = 'Push de teste enviado! Confira a barra de notificações.'
  } else if (res.message) {
    localError.value = res.message
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pt-safe pb-safe"
      role="dialog"
      aria-modal="true"
      aria-label="Central de Notificações"
      @click.self="isOpen = false"
    >
      <div class="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <!-- Cabeçalho -->
        <div class="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Bell class="w-5 h-5 text-cyan-400" />
            </div>
            <div class="min-w-0">
              <h2 class="text-base font-extrabold text-slate-50 leading-tight">
                Notificações &amp; Alertas
              </h2>
              <p class="text-[11px] text-slate-400 truncate">
                Histórico e configuração personalizável por veículo
              </p>
            </div>
          </div>

          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-800 text-slate-300 hover:text-slate-50 flex items-center justify-center shrink-0"
            aria-label="Fechar notificações"
            @click="isOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Abas -->
        <div class="px-5 py-2.5 border-b border-slate-800 grid grid-cols-2 gap-2 shrink-0 bg-slate-950/40">
          <button
            type="button"
            class="min-h-10 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2"
            :class="
              activeTab === 'recentes'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-950 border border-slate-800 text-slate-300'
            "
            @click="activeTab = 'recentes'"
          >
            <span>Recentes</span>
            <span
              v-if="unreadCount > 0"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none"
              :class="activeTab === 'recentes' ? 'bg-slate-950 text-cyan-300' : 'bg-red-500 text-white'"
            >
              {{ unreadCount > 99 ? '99+' : unreadCount }}
            </span>
          </button>

          <button
            type="button"
            class="min-h-10 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2"
            :class="
              activeTab === 'config'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-950 border border-slate-800 text-slate-300'
            "
            @click="activeTab = 'config'"
          >
            <Settings class="w-3.5 h-3.5" />
            <span>Configurar Push</span>
            <span
              v-if="!isSubscribed"
              class="w-2 h-2 rounded-full bg-amber-400"
            />
          </button>
        </div>

        <!-- Aba 1: Recentes -->
        <div v-if="activeTab === 'recentes'" class="p-4 space-y-3 overflow-y-auto flex-1">
          <div class="flex items-center justify-between gap-2 px-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {{ unreadCount > 0 ? `${unreadCount} não lida(s)` : 'Últimos alertas' }}
            </span>
            <button
              v-if="unreadCount > 0 && isOnline"
              type="button"
              class="text-xs font-bold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
              @click="markAllAsRead"
            >
              <CheckCheck class="w-3.5 h-3.5" />
              Marcar todas como lidas
            </button>
          </div>

          <div v-if="loadingNotifications && notifications.length === 0" class="py-10 flex flex-col items-center gap-2">
            <LoaderCircle class="w-6 h-6 text-cyan-400 animate-spin" />
            <span class="text-xs text-slate-400">Carregando notificações...</span>
          </div>

          <div
            v-else-if="notifications.length === 0"
            class="py-10 px-4 text-center rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5"
          >
            <Bell class="w-8 h-8 text-slate-600 mx-auto" />
            <p class="text-sm font-bold text-slate-200">Nenhuma notificação por enquanto</p>
            <p class="text-xs text-slate-400 leading-relaxed">
              Quando vencer calibragem, água/arrefecimento, troca de óleo ou documento, o alerta aparecerá aqui e no seu aparelho.
            </p>
          </div>

          <ul v-else class="space-y-2">
            <li v-for="item in notifications" :key="item.id">
              <button
                type="button"
                class="w-full text-left p-3.5 rounded-2xl border transition flex items-start gap-3"
                :class="
                  !item.read_at
                    ? 'border-cyan-400/50 bg-cyan-500/10 hover:bg-cyan-500/15'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                "
                @click="openNotification(item)"
              >
                <span
                  class="mt-1.5 w-2 h-2 rounded-full shrink-0"
                  :class="!item.read_at ? 'bg-cyan-400' : 'bg-transparent'"
                />
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex items-start justify-between gap-2">
                    <span class="text-xs font-extrabold text-slate-50 leading-snug">
                      {{ item.title }}
                    </span>
                    <span class="text-[10px] text-slate-400 tabular-nums shrink-0">
                      {{ formatRelativeTime(item.created_at) }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-300 leading-relaxed">
                    {{ item.message }}
                  </p>
                </div>
              </button>
            </li>
          </ul>
        </div>

        <!-- Aba 2: Configurar Push e Preferências -->
        <div v-else class="p-4 space-y-4 overflow-y-auto flex-1">
          <div
            v-if="feedbackMsg"
            class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200"
          >
            {{ feedbackMsg }}
          </div>

          <div
            v-if="localError || errorMessage"
            class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200 flex items-center gap-2"
            role="alert"
          >
            <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
            <span>{{ localError || errorMessage }}</span>
          </div>

          <!-- Avisos de compatibilidade -->
          <div
            v-if="needsIosInstall"
            class="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-1"
          >
            <p class="font-extrabold text-amber-300">iPhone / iPad</p>
            <p class="text-slate-300 leading-relaxed">
              No iOS, notificações push funcionam com o app na Tela de Início: toque em
              <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
            </p>
          </div>

          <div
            v-else-if="!isSupported"
            class="rounded-2xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs space-y-1"
          >
            <p class="font-extrabold text-red-300">Navegador sem suporte</p>
            <p class="text-slate-300">
              Este navegador ou modo anônimo não suporta Web Push. Use Chrome, Edge, Firefox ou PWA instalado.
            </p>
          </div>

          <div
            v-else-if="permission === 'denied'"
            class="rounded-2xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs space-y-1"
          >
            <p class="font-extrabold text-red-300">Permissão bloqueada</p>
            <p class="text-slate-300">
              Você bloqueou as notificações deste site. Libere <strong>Notificações</strong> nas configurações do navegador e tente novamente.
            </p>
          </div>

          <!-- Card Ativar neste aparelho -->
          <div
            class="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
            :class="
              isSubscribed
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-slate-800 bg-slate-950'
            "
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <Smartphone
                  class="w-4 h-4 shrink-0"
                  :class="isSubscribed ? 'text-emerald-300' : 'text-slate-400'"
                />
                <span class="text-xs font-extrabold text-slate-50">
                  {{ isSubscribed ? 'Push ativo neste aparelho' : 'Push desativado aqui' }}
                </span>
              </div>
              <p class="text-[11px] text-slate-400 mt-1">
                {{
                  activeDevices > 0
                    ? `${activeDevices} aparelho(s) conectado(s) na sua conta.`
                    : 'Ative para receber alertas mesmo com o app fechado.'
                }}
              </p>
            </div>

            <button
              type="button"
              :disabled="loading || !isSupported || permission === 'denied' || !isOnline"
              class="min-h-11 px-3.5 rounded-xl font-extrabold text-xs shrink-0 transition disabled:opacity-45"
              :class="
                isSubscribed
                  ? 'bg-red-500/15 border border-red-500/40 text-red-200'
                  : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
              "
              @click="handleToggleSubscription"
            >
              <span v-if="loading">Aguarde...</span>
              <span v-else-if="isSubscribed" class="inline-flex items-center gap-1">
                <BellOff class="w-3.5 h-3.5" /> Desativar
              </span>
              <span v-else>Ativar Agora</span>
            </button>
          </div>

          <!-- Categorias -->
          <div class="space-y-2">
            <div class="flex items-center justify-between px-1">
              <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tipos de Alertas
              </span>
              <label class="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  :checked="preferences.push_enabled"
                  :disabled="!isOnline"
                  class="w-4 h-4 accent-cyan-400 rounded"
                  @change="handleTogglePref('push_enabled', ($event.target as HTMLInputElement).checked)"
                />
                <span>Receber Push Geral</span>
              </label>
            </div>

            <div class="space-y-2" :class="!preferences.push_enabled ? 'opacity-50 pointer-events-none' : ''">
              <label
                v-for="item in categoryItems"
                :key="item.key"
                class="flex items-start justify-between gap-3 p-3 rounded-2xl border border-slate-800 bg-slate-950 cursor-pointer hover:border-slate-700 transition"
              >
                <div class="min-w-0">
                  <p class="text-xs font-extrabold text-slate-100">{{ item.title }}</p>
                  <p class="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {{ item.description }}
                  </p>
                </div>
                <input
                  type="checkbox"
                  :checked="Boolean(preferences[item.key])"
                  :disabled="!isOnline"
                  class="mt-0.5 w-4 h-4 accent-cyan-400 rounded shrink-0"
                  @change="handleTogglePref(item.key, ($event.target as HTMLInputElement).checked)"
                />
              </label>
            </div>
          </div>

          <!-- Personalização a critério do cliente + recomendações -->
          <div class="rounded-2xl border border-slate-800 bg-slate-950 p-3.5 space-y-3">
            <div class="flex items-center gap-2">
              <Sparkles class="w-4 h-4 text-cyan-400 shrink-0" />
              <div>
                <h3 class="text-xs font-extrabold text-slate-50">
                  Personalizar Antecedência e Horário
                </h3>
                <p class="text-[11px] text-slate-400">
                  Ajuste ao seu perfil de uso ou use os valores recomendados.
                </p>
              </div>
            </div>

            <div class="space-y-1">
              <label for="notif-hour" class="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Clock class="w-3.5 h-3.5 text-cyan-400" />
                Horário preferido do resumo diário
              </label>
              <select
                id="notif-hour"
                v-model.number="horarioPreferidoInput"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-50"
              >
                <option v-for="h in hourOptions" :key="h" :value="h">
                  {{ String(h).padStart(2, '0') }}:00{{ h === 8 ? ' (Recomendado)' : '' }}
                </option>
              </select>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="notif-km" class="block text-xs font-semibold text-slate-300">
                  Avisar troca antes (km)
                </label>
                <input
                  id="notif-km"
                  v-model.number="antecedenciaKmInput"
                  type="number"
                  min="50"
                  max="5000"
                  step="50"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
                />
                <div class="flex flex-wrap gap-1 pt-0.5">
                  <button
                    v-for="kmPreset in [200, 500, 1000]"
                    :key="kmPreset"
                    type="button"
                    class="px-2 py-0.5 rounded-lg border text-[10px] font-bold"
                    :class="
                      antecedenciaKmInput === kmPreset
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-700 text-slate-400'
                    "
                    @click="antecedenciaKmInput = kmPreset"
                  >
                    {{ kmPreset }} km
                  </button>
                </div>
                <p class="text-[10px] text-slate-400">💡 Recomendado: 500 km</p>
              </div>

              <div class="space-y-1">
                <label for="notif-docs-days" class="block text-xs font-semibold text-slate-300">
                  Avisar docs antes (dias)
                </label>
                <input
                  id="notif-docs-days"
                  v-model.number="antecedenciaDocsInput"
                  type="number"
                  min="1"
                  max="90"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
                />
                <div class="flex flex-wrap gap-1 pt-0.5">
                  <button
                    v-for="dayPreset in [7, 15, 30]"
                    :key="dayPreset"
                    type="button"
                    class="px-2 py-0.5 rounded-lg border text-[10px] font-bold"
                    :class="
                      antecedenciaDocsInput === dayPreset
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-700 text-slate-400'
                    "
                    @click="antecedenciaDocsInput = dayPreset"
                  >
                    {{ dayPreset }}d
                  </button>
                </div>
                <p class="text-[10px] text-slate-400">💡 Recomendado: 30 dias</p>
              </div>
            </div>

            <button
              type="button"
              :disabled="savingCustom || !isOnline"
              class="w-full min-h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-45"
              @click="handleSaveCustomThresholds"
            >
              <LoaderCircle v-if="savingCustom" class="w-4 h-4 animate-spin" />
              {{ savingCustom ? 'Salvando...' : 'Salvar Personalização' }}
            </button>
          </div>
        </div>

        <!-- Rodapé -->
        <div class="px-5 py-3.5 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-950/60">
          <button
            v-if="activeTab === 'config'"
            type="button"
            :disabled="!isSubscribed || testing || !isOnline"
            class="min-h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
            @click="handleTestPush"
          >
            <LoaderCircle v-if="testing" class="w-3.5 h-3.5 animate-spin" />
            <Send v-else class="w-3.5 h-3.5 text-cyan-400" />
            {{ testing ? 'Enviando...' : 'Testar Push' }}
          </button>

          <button
            v-else
            type="button"
            :disabled="!isOnline"
            class="min-h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
            @click="fetchNotifications"
          >
            <RefreshCw class="w-3.5 h-3.5 text-cyan-400" />
            Atualizar
          </button>

          <button
            type="button"
            class="min-h-11 px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold"
            @click="isOpen = false"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

