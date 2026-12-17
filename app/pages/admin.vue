<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Ban,
  CheckCircle2,
  Crown,
  Fuel,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-vue-next'
import {
  computeQuotaUsagePercent,
  filterAdminUsers,
  formatAdminShortDay,
  type AdminUserFilter,
  type AdminUserRow,
} from '~/utils/adminHelpers'

definePageMeta({
  layout: false,
})

const user = useSupabaseUser()
const { isAdmin, loaded: profileLoaded, fetchProfile, signOutAccount } = useUserProfile()
const { overview, users, loading, updatingUserId, error, fetchAdminData, updateUserAccount } =
  useAdminPanel()

const searchQuery = ref('')
const activeFilter = ref<AdminUserFilter>('all')
const feedbackMsg = ref<string | null>(null)
const pendingConfirm = ref<{
  userId: string
  action: 'deactivate' | 'remove_admin'
  label: string
} | null>(null)

const currentUserId = computed(() => user.value?.sub ?? null)

onMounted(async () => {
  await fetchProfile(true)
  if (isAdmin.value) {
    await fetchAdminData()
  }
})

const filteredUsers = computed(() => {
  return filterAdminUsers(users.value, searchQuery.value, activeFilter.value)
})

const maxSeriesTotal = computed(() => {
  const list = overview.value?.dailyAiSeries ?? []
  return Math.max(1, ...list.map((d) => d.total))
})

const globalUsagePercent = computed(() => {
  if (!overview.value) {
    return 0
  }
  return computeQuotaUsagePercent(
    overview.value.aiGlobal24h,
    overview.value.aiGlobalDailyLimit,
  )
})

const filterOptions: Array<{ value: AdminUserFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'deactivated', label: 'Desativados' },
  { value: 'pro', label: 'Pro' },
  { value: 'free', label: 'Grátis' },
  { value: 'admins', label: 'Admins' },
]

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return 'Nunca'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

async function handleTogglePlan(target: AdminUserRow) {
  feedbackMsg.value = null
  pendingConfirm.value = null
  const nextPlan = target.plano === 'pro' ? 'free' : 'pro'
  try {
    await updateUserAccount(target.id, { plano: nextPlan })
    feedbackMsg.value = `${target.nome} alterado para o plano ${nextPlan === 'pro' ? 'Pro' : 'Grátis'}.`
  } catch {
    // Erro tratado em error ref
  }
}

async function handleGrantProDays(target: AdminUserRow, days: number, grantBadge: boolean) {
  feedbackMsg.value = null
  pendingConfirm.value = null
  try {
    await updateUserAccount(target.id, {
      addProDays: days,
      apoiadorOficial: grantBadge ? true : undefined,
    })
    feedbackMsg.value = `+${days} dias de Plano Pro adicionados para ${target.nome}${grantBadge ? ' (com selo Apoiador Oficial)' : ''}.`
  } catch {
    // Erro tratado em error ref
  }
}

async function handleToggleOfficialBadge(target: AdminUserRow) {
  feedbackMsg.value = null
  pendingConfirm.value = null
  const nextBadge = !Boolean(target.apoiadorOficial)
  try {
    await updateUserAccount(target.id, { apoiadorOficial: nextBadge })
    feedbackMsg.value = nextBadge
      ? `Selo Apoiador Oficial ativado para ${target.nome}.`
      : `Selo Apoiador Oficial removido de ${target.nome}.`
  } catch {
    // Erro tratado em error ref
  }
}

function formatShortDate(iso: string | null | undefined): string | null {
  if (!iso) {
    return null
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date)
}

async function handleActivate(target: AdminUserRow) {
  feedbackMsg.value = null
  pendingConfirm.value = null
  try {
    await updateUserAccount(target.id, { status: 'ativa' })
    feedbackMsg.value = `Conta de ${target.nome} reativada com sucesso.`
  } catch {
    // Erro tratado em error ref
  }
}

async function handleGrantAdmin(target: AdminUserRow) {
  feedbackMsg.value = null
  pendingConfirm.value = null
  try {
    await updateUserAccount(target.id, { isAdmin: true })
    feedbackMsg.value = `${target.nome} agora tem acesso administrativo.`
  } catch {
    // Erro tratado em error ref
  }
}

async function executeConfirmedAction(target: AdminUserRow) {
  if (!pendingConfirm.value || pendingConfirm.value.userId !== target.id) {
    return
  }
  feedbackMsg.value = null
  const action = pendingConfirm.value.action
  pendingConfirm.value = null

  try {
    if (action === 'deactivate') {
      await updateUserAccount(target.id, { status: 'desativada' })
      feedbackMsg.value = `Conta de ${target.nome} desativada.`
    } else if (action === 'remove_admin') {
      await updateUserAccount(target.id, { isAdmin: false })
      feedbackMsg.value = `Permissão administrativa removida de ${target.nome}.`
    }
  } catch {
    // Erro tratado em error ref
  }
}

useHead({
  title: 'Painel Admin | Meus Veículos',
})
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
    <!-- Cabeçalho fixo -->
    <header class="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md pt-safe">
      <div class="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <NuxtLink
            to="/"
            class="min-h-11 min-w-11 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
            aria-label="Voltar ao app"
          >
            <ArrowLeft class="w-5 h-5" />
          </NuxtLink>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <ShieldCheck class="w-4 h-4 text-emerald-400 shrink-0" />
              <h1 class="text-base sm:text-lg font-extrabold text-slate-50 truncate">
                Painel Admin
              </h1>
            </div>
            <p class="text-[11px] text-slate-400 truncate">
              Gestão de usuários, planos e consumo de IA
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            v-if="isAdmin"
            type="button"
            :disabled="loading"
            class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
            @click="fetchAdminData"
          >
            <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
            <span class="hidden sm:inline">Atualizar</span>
          </button>

          <button
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400/60 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 transition"
            @click="signOutAccount('/login')"
          >
            <LogOut class="w-4 h-4" />
            <span class="hidden sm:inline">Sair</span>
          </button>
        </div>
      </div>
    </header>

    <main class="flex-1 w-full max-w-5xl mx-auto px-4 py-5 space-y-5 pb-12">
      <!-- Carregando perfil -->
      <div v-if="!profileLoaded" class="py-16 flex flex-col items-center gap-3 text-slate-400 text-sm">
        <LoaderCircle class="w-8 h-8 text-cyan-400 animate-spin" />
        <span>Verificando permissões administrativas...</span>
      </div>

      <!-- Acesso restrito -->
      <section
        v-else-if="!isAdmin"
        class="max-w-md mx-auto rounded-3xl bg-slate-900 border border-red-500/40 p-6 text-center space-y-4 mt-8"
      >
        <div class="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center">
          <ShieldAlert class="w-7 h-7 text-red-400" />
        </div>
        <div class="space-y-1.5">
          <h2 class="text-xl font-extrabold text-slate-50">
            Acesso restrito
          </h2>
          <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Esta área é exclusiva para contas administradoras. Entre com a sua conta admin para gerenciar a plataforma.
          </p>
        </div>
        <div class="flex flex-col gap-2">
          <NuxtLink
            to="/"
            class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center transition"
          >
            Voltar ao Diário de Bordo
          </NuxtLink>
          <button
            type="button"
            class="w-full min-h-12 px-4 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-bold text-xs flex items-center justify-center gap-2"
            @click="signOutAccount('/login')"
          >
            <LogOut class="w-4 h-4" />
            Trocar de conta
          </button>
        </div>
      </section>

      <!-- Conteúdo do Painel Admin -->
      <template v-else>
        <div
          v-if="error"
          class="rounded-2xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-xs sm:text-sm text-red-200 flex items-center gap-2"
          role="alert"
        >
          <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
          <span>{{ error }}</span>
        </div>

        <div
          v-if="feedbackMsg"
          class="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 class="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{{ feedbackMsg }}</span>
        </div>

        <!-- KPIs Globais -->
        <section v-if="overview" class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-1">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span class="font-semibold">Usuários</span>
              <Users class="w-4 h-4 text-cyan-400" />
            </div>
            <p class="text-2xl font-extrabold text-slate-50 tabular-nums">
              {{ overview.totalUsers }}
            </p>
            <p class="text-[11px] text-slate-400 tabular-nums">
              {{ overview.activeUsers }} ativos · {{ overview.deactivatedUsers }} desativados
            </p>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-1">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span class="font-semibold">Planos</span>
              <Crown class="w-4 h-4 text-amber-400" />
            </div>
            <p class="text-2xl font-extrabold text-amber-300 tabular-nums">
              {{ overview.proUsers }} Pro
            </p>
            <p class="text-[11px] text-slate-400 tabular-nums">
              {{ overview.freeUsers }} Grátis · {{ overview.supportersCount ?? 0 }} Apoiador(es)
            </p>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-1">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span class="font-semibold">Garagem Global</span>
              <Fuel class="w-4 h-4 text-emerald-400" />
            </div>
            <p class="text-2xl font-extrabold text-slate-50 tabular-nums">
              {{ overview.totalFuelEntries }}
            </p>
            <p class="text-[11px] text-slate-400 tabular-nums">
              abastecimentos em {{ overview.totalVehicles }} veículos
            </p>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span class="font-semibold">IA Global (24h)</span>
              <Sparkles class="w-4 h-4 text-cyan-400" />
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <p class="text-2xl font-extrabold text-cyan-300 tabular-nums">
                {{ overview.aiGlobal24h }}
              </p>
              <span class="text-xs font-bold text-slate-400 tabular-nums">
                / {{ overview.aiGlobalDailyLimit }}
              </span>
            </div>
            <div class="h-1.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="globalUsagePercent >= 85 ? 'bg-amber-400' : 'bg-cyan-400'"
                :style="{ width: `${globalUsagePercent}%` }"
              />
            </div>
            <p class="text-[11px] text-slate-400 tabular-nums">
              OCR: {{ overview.aiOcr24h }} · Chat: {{ overview.aiAssistant24h }}
            </p>
          </div>
        </section>

        <!-- Consumo de IA nos últimos 7 dias -->
        <section v-if="overview" class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
                Uso de IA — Últimos 7 dias
              </h2>
              <p class="text-xs text-slate-400 tabular-nums">
                7d: {{ overview.ai7dTotal }} chamadas · 30d: {{ overview.ai30dTotal }} (OCR {{ overview.aiOcr30d }} / Chat {{ overview.aiAssistant30d }})
              </p>
            </div>
            <div class="flex items-center gap-3 text-[11px] font-semibold">
              <span class="inline-flex items-center gap-1.5 text-cyan-300">
                <span class="w-2.5 h-2.5 rounded-xs bg-cyan-400" />
                OCR
              </span>
              <span class="inline-flex items-center gap-1.5 text-emerald-300">
                <span class="w-2.5 h-2.5 rounded-xs bg-emerald-400" />
                Assistente
              </span>
            </div>
          </div>

          <div class="grid grid-cols-7 gap-2 items-end h-28 pt-2">
            <div
              v-for="point in overview.dailyAiSeries"
              :key="point.day"
              class="flex flex-col items-center gap-1.5 h-full justify-end"
            >
              <span class="text-[10px] font-bold text-slate-400 tabular-nums">
                {{ point.total }}
              </span>
              <div class="w-full max-w-10 flex-1 flex flex-col justify-end rounded-lg bg-slate-950 border border-slate-800/80 overflow-hidden p-0.5">
                <div
                  v-if="point.assistente > 0"
                  class="w-full bg-emerald-400/90 rounded-t-xs"
                  :style="{ height: `${Math.max(4, Math.round((point.assistente / maxSeriesTotal) * 100))}%` }"
                />
                <div
                  v-if="point.ocr > 0"
                  class="w-full bg-cyan-400/90 rounded-b-xs"
                  :style="{ height: `${Math.max(4, Math.round((point.ocr / maxSeriesTotal) * 100))}%` }"
                />
              </div>
              <span class="text-[10px] text-slate-400 tabular-nums">
                {{ formatAdminShortDay(point.day) }}
              </span>
            </div>
          </div>
        </section>

        <!-- Gestão de Usuários -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
                Contas cadastradas ({{ filteredUsers.length }})
              </h2>
              <p class="text-xs text-slate-400">
                Altere planos, ative/desative contas ou defina administradores
              </p>
            </div>

            <div class="relative w-full sm:w-72">
              <Search class="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="searchQuery"
                type="search"
                placeholder="Buscar por nome ou e-mail..."
                class="w-full min-h-11 pl-10 pr-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="opt in filterOptions"
              :key="opt.value"
              type="button"
              class="min-h-10 px-3 rounded-xl border text-xs font-bold transition"
              :class="
                activeFilter === opt.value
                  ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              "
              @click="activeFilter = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>

          <div v-if="loading && users.length === 0" class="py-10 flex justify-center">
            <LoaderCircle class="w-7 h-7 text-cyan-400 animate-spin" />
          </div>

          <div
            v-else-if="filteredUsers.length === 0"
            class="rounded-xl bg-slate-950 border border-slate-800 p-6 text-center text-xs text-slate-400"
          >
            Nenhuma conta encontrada para esse filtro.
          </div>

          <ul v-else class="space-y-3">
            <li
              v-for="u in filteredUsers"
              :key="u.id"
              class="rounded-2xl bg-slate-950 border border-slate-800 p-4 space-y-3"
            >
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-extrabold text-sm sm:text-base text-slate-50 truncate">
                      {{ u.nome }}
                    </span>
                    <span
                      v-if="u.id === currentUserId"
                      class="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold"
                    >
                      Você
                    </span>
                  </div>
                  <p class="text-xs text-slate-400 truncate">
                    {{ u.email }}
                  </p>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-if="u.apoiadorOficial"
                    class="px-2 py-0.5 rounded-md border bg-amber-500/15 border-amber-400/50 text-amber-300 text-[11px] font-extrabold uppercase inline-flex items-center gap-1"
                  >
                    <Award class="w-3 h-3" />
                    Apoiador Oficial
                  </span>
                  <span
                    v-if="u.isAdmin"
                    class="px-2 py-0.5 rounded-md border bg-emerald-500/15 border-emerald-400/50 text-emerald-300 text-[11px] font-extrabold uppercase"
                  >
                    Admin
                  </span>
                  <span
                    class="px-2 py-0.5 rounded-md border text-[11px] font-extrabold uppercase"
                    :class="
                      u.plano === 'pro'
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                        : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                    "
                  >
                    {{ u.plano === 'pro' ? 'Pro' : 'Grátis' }}
                    <template v-if="u.plano === 'pro' && formatShortDate(u.proAte)">
                      · até {{ formatShortDate(u.proAte) }}
                    </template>
                    <template v-else-if="u.proExpired && formatShortDate(u.proAte)">
                      (Expirou {{ formatShortDate(u.proAte) }})
                    </template>
                  </span>
                  <span
                    class="px-2 py-0.5 rounded-md border text-[11px] font-bold"
                    :class="
                      u.status === 'ativa'
                        ? 'bg-slate-900 border-slate-700 text-emerald-300'
                        : 'bg-red-500/15 border-red-500/40 text-red-300'
                    "
                  >
                    {{ u.status === 'ativa' ? 'Ativa' : 'Desativada' }}
                  </span>
                </div>
              </div>

              <!-- Métricas do usuário -->
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-slate-900/80 border border-slate-800/80 px-3 py-2 text-xs tabular-nums">
                <div>
                  <span class="block text-[10px] uppercase text-slate-500">Garagem</span>
                  <strong class="text-slate-200">{{ u.vehiclesCount }} veíc. · {{ u.entriesCount }} abast.</strong>
                </div>
                <div>
                  <span class="block text-[10px] uppercase text-slate-500">IA 24h</span>
                  <strong class="text-cyan-300">OCR {{ u.ocr24h }} · Chat {{ u.assistant24h }}</strong>
                </div>
                <div>
                  <span class="block text-[10px] uppercase text-slate-500">IA 30 dias</span>
                  <strong class="text-slate-200">{{ u.ai30d }} chamadas</strong>
                </div>
                <div>
                  <span class="block text-[10px] uppercase text-slate-500">Último login</span>
                  <strong class="text-slate-300">{{ formatDateTime(u.lastSignInAt) }}</strong>
                </div>
              </div>

              <!-- Confirmação em 2 passos quando aplicável -->
              <div
                v-if="pendingConfirm && pendingConfirm.userId === u.id"
                class="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <span class="text-xs font-semibold text-amber-200">
                  Confirmar: {{ pendingConfirm.label }}?
                </span>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                    @click="pendingConfirm = null"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    :disabled="updatingUserId === u.id"
                    class="min-h-10 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold"
                    @click="executeConfirmedAction(u)"
                  >
                    Confirmar
                  </button>
                </div>
              </div>

              <!-- Ações -->
              <div class="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-amber-500/15 border border-amber-400/45 hover:bg-amber-500/25 text-xs font-extrabold text-amber-200 transition disabled:opacity-50"
                  @click="handleGrantProDays(u, 30, false)"
                >
                  +30d Pro
                </button>
                <button
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-amber-500/15 border border-amber-400/45 hover:bg-amber-500/25 text-xs font-extrabold text-amber-200 transition disabled:opacity-50"
                  @click="handleGrantProDays(u, 90, true)"
                >
                  +90d Pro + Selo
                </button>
                <button
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-amber-500/15 border border-amber-400/45 hover:bg-amber-500/25 text-xs font-extrabold text-amber-200 transition disabled:opacity-50"
                  @click="handleGrantProDays(u, 365, true)"
                >
                  +1 ano Pro + Selo
                </button>
                <button
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400/60 text-xs font-bold text-slate-200 transition disabled:opacity-50 inline-flex items-center gap-1"
                  @click="handleToggleOfficialBadge(u)"
                >
                  <Award class="w-3.5 h-3.5 text-amber-300" />
                  {{ u.apoiadorOficial ? 'Remover Selo' : 'Dar Selo' }}
                </button>
                <button
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400/60 text-xs font-bold text-slate-200 transition disabled:opacity-50"
                  @click="handleTogglePlan(u)"
                >
                  {{ u.plano === 'pro' ? 'Mudar para Grátis' : 'Pro Vitalício' }}
                </button>

                <button
                  v-if="u.status === 'desativada'"
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 text-xs font-bold transition disabled:opacity-50"
                  @click="handleActivate(u)"
                >
                  Reativar conta
                </button>
                <button
                  v-else
                  type="button"
                  :disabled="updatingUserId === u.id || u.id === currentUserId"
                  class="min-h-10 px-3 rounded-xl bg-slate-900 border border-red-500/35 hover:border-red-400 text-red-300 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-40"
                  @click="
                    pendingConfirm = {
                      userId: u.id,
                      action: 'deactivate',
                      label: `desativar a conta de ${u.nome}`,
                    }
                  "
                >
                  <Ban class="w-3.5 h-3.5" />
                  Desativar
                </button>

                <button
                  v-if="!u.isAdmin"
                  type="button"
                  :disabled="updatingUserId === u.id"
                  class="min-h-10 px-3 rounded-xl bg-slate-900 border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                  @click="handleGrantAdmin(u)"
                >
                  <ShieldCheck class="w-3.5 h-3.5" />
                  Tornar Admin
                </button>
                <button
                  v-else
                  type="button"
                  :disabled="updatingUserId === u.id || u.id === currentUserId"
                  class="min-h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400/60 text-slate-300 text-xs font-bold transition disabled:opacity-40"
                  @click="
                    pendingConfirm = {
                      userId: u.id,
                      action: 'remove_admin',
                      label: `remover permissão Admin de ${u.nome}`,
                    }
                  "
                >
                  Remover Admin
                </button>
              </div>
            </li>
          </ul>
        </section>

        <!-- Guia de separação em 2 contas -->
        <section class="rounded-2xl bg-slate-900/60 border border-slate-800 p-4 space-y-2">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            Separação de Conta Pessoal e Conta Admin
          </h3>
          <ol class="text-xs text-slate-300 space-y-1 list-decimal list-inside leading-relaxed">
            <li>Crie uma nova conta com seu 2º e-mail exclusivo para administração.</li>
            <li>Aqui no Painel Admin, clique em <strong>Tornar Admin</strong> nessa nova conta.</li>
            <li>Entre com a nova conta no <strong>/admin</strong> e clique em <strong>Remover Admin</strong> na sua conta pessoal (ela continuará no plano <strong>Pro</strong>).</li>
          </ol>
        </section>
      </template>
    </main>
  </div>
</template>

