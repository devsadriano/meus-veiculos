<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Heart,
  KeyRound,
  LogOut,
  Mail,
  ShieldAlert,
  Sparkles,
  User,
} from 'lucide-vue-next'

const user = useSupabaseUser()
const {
  displayName,
  plan,
  proAte,
  proExpired,
  apoiadorOficial,
  isAdmin,
  aiQuota,
  loadingQuota,
  fetchProfile,
  fetchAiQuota,
  updateName,
  updateEmail,
  updatePassword,
  deactivateAccount,
  signOutAccount,
} = useUserProfile()

const planLabel = computed(() => {
  return (aiQuota.value?.plano ?? plan.value) === 'pro' ? 'Pro' : 'Grátis'
})

const proAteFormatted = computed(() => {
  if (!proAte.value) {
    return null
  }
  const date = new Date(proAte.value)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date)
})

const proDaysRemaining = computed(() => {
  if (!proAte.value) {
    return null
  }
  const ms = new Date(proAte.value).getTime() - Date.now()
  if (!Number.isFinite(ms)) {
    return null
  }
  return Math.max(0, Math.ceil(ms / 86_400_000))
})

function calcUsagePercent(used: number, limit: number): number {
  if (limit <= 0) {
    return 0
  }
  return Math.min(100, Math.round((used / limit) * 100))
}

const nomeInput = ref('')
const savingName = ref(false)
const nameSuccess = ref<string | null>(null)
const nameError = ref<string | null>(null)

const emailInput = ref('')
const savingEmail = ref(false)
const emailSuccess = ref<string | null>(null)
const emailError = ref<string | null>(null)

const newPassword = ref('')
const confirmPassword = ref('')
const savingPassword = ref(false)
const passwordSuccess = ref<string | null>(null)
const passwordError = ref<string | null>(null)

const signingOut = ref(false)

const showDeactivateConfirm = ref(false)
const deactivateKeyword = ref('')
const deactivating = ref(false)
const deactivateError = ref<string | null>(null)

onMounted(async () => {
  await Promise.all([fetchProfile(), fetchAiQuota()])
  nomeInput.value = displayName.value
  emailInput.value = user.value?.email ?? ''
})

watch(displayName, (val) => {
  if (!nomeInput.value) {
    nomeInput.value = val
  }
})

function translateError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('should be different')) {
    return 'A nova senha deve ser diferente da senha atual.'
  }
  if (lower.includes('at least 6 characters')) {
    return 'A senha deve ter pelo menos 6 caracteres.'
  }
  if (lower.includes('rate limit') || lower.includes('once every 60 seconds')) {
    return 'Muitas solicitações seguidas. Aguarde um instante antes de tentar novamente.'
  }
  if (lower.includes('already been registered') || lower.includes('already exists')) {
    return 'Este e-mail já está em uso por outra conta.'
  }
  return message
}

async function handleSaveName() {
  nameSuccess.value = null
  nameError.value = null
  savingName.value = true
  try {
    await updateName(nomeInput.value)
    nameSuccess.value = 'Nome atualizado com sucesso.'
  } catch (err) {
    nameError.value = err instanceof Error ? err.message : 'Erro ao salvar nome.'
  } finally {
    savingName.value = false
  }
}

async function handleSaveEmail() {
  emailSuccess.value = null
  emailError.value = null

  const trimmed = emailInput.value.trim()
  if (!trimmed || trimmed === user.value?.email) {
    emailError.value = 'Informe um novo endereço de e-mail diferente do atual.'
    return
  }

  savingEmail.value = true
  try {
    await updateEmail(trimmed)
    emailSuccess.value =
      'Solicitação enviada! Confira sua caixa de entrada (no e-mail novo e/ou atual) para confirmar a troca.'
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao atualizar e-mail.'
    emailError.value = translateError(raw)
  } finally {
    savingEmail.value = false
  }
}

async function handleSavePassword() {
  passwordSuccess.value = null
  passwordError.value = null

  if (newPassword.value.length < 6) {
    passwordError.value = 'A nova senha deve ter pelo menos 6 caracteres.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = 'As senhas digitadas não coincidem.'
    return
  }

  savingPassword.value = true
  try {
    await updatePassword(newPassword.value)
    newPassword.value = ''
    confirmPassword.value = ''
    passwordSuccess.value = 'Senha alterada com sucesso.'
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao alterar senha.'
    passwordError.value = translateError(raw)
  } finally {
    savingPassword.value = false
  }
}

async function handleSignOut() {
  signingOut.value = true
  try {
    await signOutAccount('/login')
  } finally {
    signingOut.value = false
  }
}

const canDeactivate = computed(() => {
  return !deactivating.value && deactivateKeyword.value.trim().toUpperCase() === 'DESATIVAR'
})

async function handleDeactivate() {
  if (!canDeactivate.value) {
    return
  }
  deactivateError.value = null
  deactivating.value = true
  try {
    await deactivateAccount()
  } catch (err) {
    deactivateError.value = err instanceof Error ? err.message : 'Erro ao desativar conta.'
    deactivating.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Cabeçalho -->
    <div class="flex items-center gap-3">
      <NuxtLink
        to="/"
        class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
        aria-label="Voltar para Abastecer"
      >
        <ArrowLeft class="w-5 h-5" />
      </NuxtLink>
      <div>
        <h1 class="text-xl font-extrabold text-slate-50">
          Minha Conta
        </h1>
        <p class="text-xs text-slate-400">
          Gerencie seu perfil, acesso e segurança
        </p>
      </div>
    </div>

    <!-- Grade principal 2 colunas no Desktop -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
      <!-- Cartão 0: Plano e Uso de IA -->
      <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Sparkles class="w-4 h-4 text-cyan-400" />
          <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
            Plano & Uso de IA
          </h2>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap justify-end">
          <span
            v-if="apoiadorOficial"
            class="px-2 py-0.5 rounded-lg border bg-amber-500/15 border-amber-400/50 text-amber-300 text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1"
          >
            <Award class="w-3.5 h-3.5" />
            Apoiador Oficial
          </span>
          <span
            v-if="isAdmin"
            class="px-2 py-0.5 rounded-lg border bg-emerald-500/15 border-emerald-400/50 text-emerald-300 text-xs font-extrabold uppercase tracking-wider"
          >
            Admin
          </span>
          <span
            class="px-2.5 py-0.5 rounded-lg border text-xs font-extrabold uppercase tracking-wider"
            :class="
              (aiQuota?.plano ?? plan) === 'free'
                ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300'
                : 'bg-amber-500/15 border-amber-400/50 text-amber-300'
            "
          >
            {{ planLabel }}
          </span>
        </div>
      </div>

      <div v-if="loadingQuota && !aiQuota" class="space-y-2">
        <div class="h-10 rounded-xl bg-slate-950 animate-pulse" />
        <div class="h-10 rounded-xl bg-slate-950 animate-pulse" />
      </div>

      <div v-else-if="aiQuota" class="space-y-3">
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-slate-300">Leituras de foto (OCR) hoje</span>
            <span class="font-bold text-slate-100 tabular-nums">
              {{ aiQuota.ocrUsedToday }}/{{ aiQuota.ocrDailyLimit }}
            </span>
          </div>
          <div class="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              class="h-full rounded-full transition-all"
              :class="
                aiQuota.ocrUsedToday >= aiQuota.ocrDailyLimit ? 'bg-amber-400' : 'bg-cyan-400'
              "
              :style="{ width: `${calcUsagePercent(aiQuota.ocrUsedToday, aiQuota.ocrDailyLimit)}%` }"
            />
          </div>
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-slate-300">Perguntas ao Assistente IA hoje</span>
            <span class="font-bold text-slate-100 tabular-nums">
              {{ aiQuota.assistantUsedToday }}/{{ aiQuota.assistantDailyLimit }}
            </span>
          </div>
          <div class="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              class="h-full rounded-full transition-all"
              :class="
                aiQuota.assistantUsedToday >= aiQuota.assistantDailyLimit
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
              "
              :style="{
                width: `${calcUsagePercent(aiQuota.assistantUsedToday, aiQuota.assistantDailyLimit)}%`,
              }"
            />
          </div>
        </div>
      </div>

      <p
        v-if="(aiQuota?.plano ?? plan) === 'pro' && proAteFormatted"
        class="text-xs text-amber-200 font-semibold"
      >
        Plano Pro ativo até {{ proAteFormatted }}
        <span v-if="proDaysRemaining !== null">({{ proDaysRemaining }} dia(s) restantes)</span>.
      </p>
      <p
        v-else-if="proExpired && proAteFormatted"
        class="text-xs text-amber-200"
      >
        Seu período Pro encerrou em {{ proAteFormatted }} e sua conta voltou ao Plano Grátis.
      </p>

      <p class="text-[11px] text-slate-400 leading-relaxed">
        Registros manuais, gráficos e sincronização offline são ilimitados em qualquer plano.
      </p>

      <NuxtLink
        to="/apoiar"
        class="w-full min-h-11 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 font-bold text-xs flex items-center justify-center gap-2 transition"
      >
        <Heart class="w-4 h-4" />
        {{
          (aiQuota?.plano ?? plan) === 'pro'
            ? 'Renovar ou incentivar o projeto'
            : 'Apoiar o projeto e liberar Plano Pro (40 OCR / 60 IA)'
        }}
      </NuxtLink>

      <NuxtLink
        v-if="isAdmin"
        to="/admin"
        class="w-full min-h-11 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-bold text-xs flex items-center justify-center gap-2 transition"
      >
        Abrir Painel Admin
      </NuxtLink>
    </section>

    <!-- Cartão 1: Editar Nome -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5">
      <div class="flex items-center gap-2">
        <User class="w-4 h-4 text-cyan-400" />
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
          Perfil
        </h2>
      </div>

      <form class="space-y-3" @submit.prevent="handleSaveName">
        <div class="space-y-1">
          <label for="account-name" class="block text-xs font-semibold text-slate-300">
            Nome de exibição
          </label>
          <input
            id="account-name"
            v-model="nomeInput"
            type="text"
            required
            placeholder="Seu nome"
            class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div
          v-if="nameSuccess"
          class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 class="w-4 h-4 shrink-0" />
          <span>{{ nameSuccess }}</span>
        </div>

        <div
          v-if="nameError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200"
        >
          {{ nameError }}
        </div>

        <button
          type="submit"
          :disabled="savingName"
          class="w-full min-h-12 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm transition disabled:opacity-50"
        >
          {{ savingName ? 'Salvando...' : 'Salvar nome' }}
        </button>
      </form>
    </section>

    <!-- Cartão 2: Alterar E-mail -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5">
      <div class="flex items-center gap-2">
        <Mail class="w-4 h-4 text-cyan-400" />
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
          E-mail de acesso
        </h2>
      </div>

      <p class="text-xs text-slate-400">
        E-mail atual: <strong class="text-slate-200">{{ user?.email }}</strong>
      </p>

      <form class="space-y-3" @submit.prevent="handleSaveEmail">
        <div class="space-y-1">
          <label for="account-email" class="block text-xs font-semibold text-slate-300">
            Novo e-mail
          </label>
          <input
            id="account-email"
            v-model="emailInput"
            type="email"
            inputmode="email"
            required
            placeholder="novo@email.com"
            class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div
          v-if="emailSuccess"
          class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-start gap-2"
        >
          <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" />
          <span>{{ emailSuccess }}</span>
        </div>

        <div
          v-if="emailError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200"
        >
          {{ emailError }}
        </div>

        <button
          type="submit"
          :disabled="savingEmail"
          class="w-full min-h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-bold text-sm transition disabled:opacity-50"
        >
          {{ savingEmail ? 'Enviando confirmação...' : 'Atualizar e-mail' }}
        </button>
      </form>
    </section>

    <!-- Cartão 3: Alterar Senha -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5">
      <div class="flex items-center gap-2">
        <KeyRound class="w-4 h-4 text-cyan-400" />
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-200">
          Alterar Senha
        </h2>
      </div>

      <form class="space-y-3" @submit.prevent="handleSavePassword">
        <div class="space-y-1">
          <label for="account-new-password" class="block text-xs font-semibold text-slate-300">
            Nova senha (mín. 6 caracteres)
          </label>
          <input
            id="account-new-password"
            v-model="newPassword"
            type="password"
            autocomplete="new-password"
            required
            placeholder="••••••••"
            class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div class="space-y-1">
          <label for="account-confirm-password" class="block text-xs font-semibold text-slate-300">
            Confirmar nova senha
          </label>
          <input
            id="account-confirm-password"
            v-model="confirmPassword"
            type="password"
            autocomplete="new-password"
            required
            placeholder="••••••••"
            class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div
          v-if="passwordSuccess"
          class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 class="w-4 h-4 shrink-0" />
          <span>{{ passwordSuccess }}</span>
        </div>

        <div
          v-if="passwordError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200"
        >
          {{ passwordError }}
        </div>

        <button
          type="submit"
          :disabled="savingPassword"
          class="w-full min-h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-bold text-sm transition disabled:opacity-50"
        >
          {{ savingPassword ? 'Atualizando senha...' : 'Alterar senha' }}
        </button>
      </form>
    </section>
    </div>

    <!-- Grade inferior: Manual + Logoff | Desativar Conta -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
      <div class="space-y-4">
        <!-- Cartão 4: Manual de Uso & PDF -->
        <NuxtLink
          to="/manual"
          class="rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/60 p-4 flex items-center justify-between gap-3 transition"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <BookOpen class="w-5 h-5 text-cyan-400" />
            </div>
            <div class="min-w-0">
              <p class="text-sm font-extrabold text-slate-50 truncate">
                Manual de Uso &amp; PDF
              </p>
              <p class="text-xs text-slate-400 truncate">
                Guia completo do sistema com download em PDF
              </p>
            </div>
          </div>
          <ChevronRight class="w-4 h-4 text-cyan-400 shrink-0" />
        </NuxtLink>

        <!-- Cartão 5: Logoff -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <button
            type="button"
            :disabled="signingOut"
            class="w-full min-h-12 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
            @click="handleSignOut"
          >
            <LogOut class="w-4 h-4" />
            {{ signingOut ? 'Saindo...' : 'Sair da conta (Logoff)' }}
          </button>
        </section>
      </div>

      <!-- Cartão 6: Zona de Perigo — Desativar Conta -->
      <section class="rounded-2xl bg-red-950/20 border border-red-500/35 p-4 space-y-3.5">
      <div class="flex items-start gap-2.5">
        <ShieldAlert class="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
        <div class="space-y-1">
          <h2 class="text-sm font-extrabold uppercase tracking-wider text-red-300">
            Desativar Conta
          </h2>
          <p class="text-xs text-slate-300 leading-relaxed">
            Sua conta será marcada como <strong class="text-slate-100">desativada</strong> no banco e bloqueada para uso, mas seus veículos e abastecimentos permanecerão preservados.
          </p>
        </div>
      </div>

      <button
        v-if="!showDeactivateConfirm"
        type="button"
        class="w-full min-h-12 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-200 font-bold text-sm transition"
        @click="showDeactivateConfirm = true"
      >
        Desativar minha conta
      </button>

      <div v-else class="rounded-xl bg-slate-950/90 border border-red-500/40 p-3.5 space-y-3">
        <div class="flex items-start gap-2 text-xs text-amber-200">
          <AlertTriangle class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>
            Para confirmar, digite <strong class="text-red-300">DESATIVAR</strong> no campo abaixo.
          </span>
        </div>

        <input
          v-model="deactivateKeyword"
          type="text"
          placeholder="Digite DESATIVAR"
          class="w-full min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 uppercase focus:outline-none focus:border-red-400"
        />

        <div
          v-if="deactivateError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200"
        >
          {{ deactivateError }}
        </div>

        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            :disabled="deactivating"
            class="min-h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold"
            @click="showDeactivateConfirm = false; deactivateKeyword = ''"
          >
            Cancelar
          </button>
          <button
            type="button"
            :disabled="!canDeactivate"
            class="min-h-12 rounded-xl bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold transition disabled:opacity-40"
            @click="handleDeactivate"
          >
            {{ deactivating ? 'Desativando...' : 'Confirmar desativação' }}
          </button>
        </div>
      </div>
      </section>
    </div>
  </div>
</template>

