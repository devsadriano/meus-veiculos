<script setup lang="ts">
import { Fuel } from 'lucide-vue-next'

definePageMeta({
  layout: false,
})

const supabase = useSupabaseClient()
const user = useSupabaseUser()
const route = useRoute()
const runtimeConfig = useRuntimeConfig()

const deactivatedBanner = computed(() => route.query.desativada === '1')

const isLoginMode = ref(route.query.modo !== 'cadastro')
const isRecoveryMode = ref(false)
const isOtpMode = ref(false)
const otpCode = ref('')
const recoveryEmail = ref('')
const loading = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

const form = reactive({
  nome: '',
  email: '',
  password: '',
  confirmPassword: '',
})

const hasSupabaseKey = computed(() => {
  const pub = runtimeConfig.public as { supabase?: { key?: string } }
  return Boolean(pub?.supabase?.key)
})

const loadingLabel = computed(() => {
  if (isRecoveryMode.value || isOtpMode.value) {
    return 'PROCESSANDO'
  }
  return isLoginMode.value ? 'AUTENTICANDO' : 'CRIANDO CONTA'
})

watch(
  () => user.value?.sub,
  (uid) => {
    if (uid && !isOtpMode.value && !isRecoveryMode.value) {
      void navigateTo('/', { replace: true })
    }
  },
  { immediate: true },
)

watch(otpCode, (val) => {
  const digits = val.replace(/\D/g, '').slice(0, 8)
  if (digits !== val) {
    otpCode.value = digits
  }
})

function toggleMode() {
  isLoginMode.value = !isLoginMode.value
  errorMsg.value = ''
  successMsg.value = ''
  form.password = ''
  form.confirmPassword = ''
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada.'
  }
  if (lower.includes('user already registered')) {
    return 'Já existe uma conta cadastrada com este e-mail.'
  }
  if (lower.includes('once every 60 seconds') || lower.includes('rate limit')) {
    return 'Por segurança, aguarde alguns instantes antes de tentar novamente.'
  }
  if (lower.includes('user not found') || lower.includes('user_not_found')) {
    return 'Usuário não encontrado.'
  }
  if (lower.includes('invalid') || lower.includes('expired') || lower.includes('token')) {
    return 'Código inválido ou expirado.'
  }
  if (lower.includes('at least 6 characters') || lower.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.'
  }
  return message || 'Ocorreu um erro. Tente novamente.'
}

async function handleRequestRecovery() {
  errorMsg.value = ''
  successMsg.value = ''

  if (!hasSupabaseKey.value) {
    errorMsg.value = 'Chave pública do Supabase (NUXT_PUBLIC_SUPABASE_KEY) não configurada no .env.'
    return
  }

  const trimmed = recoveryEmail.value.trim()
  if (!trimmed) {
    errorMsg.value = 'Por favor, insira o e-mail cadastrado.'
    return
  }

  loading.value = true
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/confirm?type=recovery`,
    })
    if (error) {
      throw error
    }
    recoveryEmail.value = trimmed
    successMsg.value = 'E-mail de recuperação enviado com sucesso!'
    setTimeout(() => {
      isRecoveryMode.value = false
      isOtpMode.value = true
      otpCode.value = ''
      successMsg.value = ''
      errorMsg.value = ''
    }, 1500)
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao enviar e-mail de recuperação.'
    errorMsg.value = translateAuthError(raw)
  } finally {
    loading.value = false
  }
}

async function handleVerifyOtp() {
  errorMsg.value = ''
  successMsg.value = ''

  if (!otpCode.value || otpCode.value.length !== 8) {
    errorMsg.value = 'O código deve conter exatamente 8 dígitos.'
    return
  }

  loading.value = true
  try {
    const { error } = await supabase.auth.verifyOtp({
      email: recoveryEmail.value.trim(),
      token: otpCode.value,
      type: 'recovery',
    })
    if (error) {
      throw error
    }
    successMsg.value = 'Código validado com sucesso! Redirecionando...'
    setTimeout(() => {
      void navigateTo('/alterar-senha', { replace: true })
    }, 1200)
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Código inválido ou expirado.'
    errorMsg.value = translateAuthError(raw)
  } finally {
    loading.value = false
  }
}

async function handleSubmit() {
  errorMsg.value = ''
  successMsg.value = ''

  if (!hasSupabaseKey.value) {
    errorMsg.value = 'Chave pública do Supabase (NUXT_PUBLIC_SUPABASE_KEY) não configurada no .env.'
    return
  }

  const trimmedEmail = form.email.trim()
  if (!trimmedEmail || !form.password) {
    errorMsg.value = 'Preencha e-mail e senha para continuar.'
    return
  }

  loading.value = true
  try {
    if (isLoginMode.value) {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password: form.password,
      })
      if (error) {
        throw error
      }
      await navigateTo('/', { replace: true })
    } else {
      if (form.password.length < 6) {
        throw new Error('A senha deve ter pelo menos 6 caracteres.')
      }
      if (form.password !== form.confirmPassword) {
        throw new Error('As senhas não coincidem.')
      }

      const trimmedName = form.nome.trim()
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: form.password,
        options: {
          emailRedirectTo: `${window.location.origin}/confirm`,
          data: trimmedName ? { nome: trimmedName } : undefined,
        },
      })
      if (error) {
        throw error
      }
      if (data.session) {
        await navigateTo('/', { replace: true })
      } else {
        isLoginMode.value = true
        form.email = trimmedEmail
        form.password = ''
        form.confirmPassword = ''
        successMsg.value = 'Conta criada! Confira seu e-mail para confirmar o cadastro e faça login abaixo.'
      }
    }
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Ocorreu um erro. Tente novamente.'
    errorMsg.value = translateAuthError(raw)
  } finally {
    loading.value = false
  }
}

useHead({
  title: 'Meus Veículos | Acesso ao Sistema',
  meta: [
    {
      name: 'description',
      content: 'Entre no Meus Veículos para gerenciar abastecimentos e acompanhar o consumo da sua garagem.',
    },
  ],
})
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-50 flex flex-col md:flex-row relative overflow-hidden">
    <!-- Overlay global de loading -->
    <div
      v-if="loading"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md"
    >
      <div class="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl flex flex-col items-center gap-5">
        <div class="relative w-14 h-14">
          <div class="absolute inset-0 border-4 border-cyan-400/20 rounded-full" />
          <div class="absolute inset-0 border-4 border-cyan-400 rounded-full border-t-transparent animate-spin" />
        </div>
        <div class="text-center space-y-1">
          <span class="block text-cyan-400 font-extrabold tracking-widest text-lg">
            {{ loadingLabel }}
          </span>
          <span class="text-xs text-slate-400 font-semibold uppercase tracking-wider block">
            Aguarde um momento...
          </span>
        </div>
      </div>
    </div>

    <!-- Coluna esquerda: branding desktop -->
    <div class="hidden md:flex flex-col items-center justify-center w-1/2 p-12 relative overflow-hidden bg-slate-900 border-r border-slate-800">
      <div class="absolute -top-24 -left-24 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
      <div class="absolute -bottom-24 -right-24 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div class="relative z-10 text-center space-y-6 flex flex-col items-center max-w-sm">
        <div class="w-28 h-28 rounded-3xl bg-slate-950 border border-slate-700 shadow-2xl flex items-center justify-center">
          <img src="/favicon.svg" alt="Meus Veículos" class="w-20 h-20" />
        </div>

        <div class="space-y-2">
          <h1 class="text-4xl font-extrabold tracking-tight text-slate-50">
            Meus Veículos
          </h1>
          <div class="flex items-center justify-center gap-3">
            <div class="h-px w-10 bg-cyan-400/40" />
            <p class="text-cyan-400 font-bold text-xs tracking-widest uppercase">
              Diário de Bordo Multi-Veículo
            </p>
            <div class="h-px w-10 bg-cyan-400/40" />
          </div>
        </div>

        <p class="text-sm text-slate-400 leading-relaxed">
          Registro rápido de abastecimentos na estrada, leitura assistida da bomba e histórico completo por veículo.
        </p>
      </div>
    </div>

    <!-- Coluna direita: formulário -->
    <div class="w-full md:w-1/2 min-h-dvh flex items-center justify-center p-4 md:p-6 pt-safe pb-safe relative">
      <div class="md:hidden absolute -top-24 -left-24 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />

      <div class="w-full max-w-md relative z-10 space-y-5 py-4">
        <!-- Branding mobile -->
        <div class="md:hidden text-center flex flex-col items-center justify-center space-y-2 mobile-branding">
          <div class="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center shadow-lg">
            <Fuel class="w-8 h-8 text-cyan-400" />
          </div>
          <span class="text-xl font-extrabold tracking-tight text-slate-50">
            Meus Veículos
          </span>
        </div>

        <div
          v-if="!hasSupabaseKey"
          class="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3.5 text-xs text-amber-200 leading-relaxed"
        >
          <strong class="font-bold text-amber-300">Configuração pendente:</strong> defina
          <code class="px-1 py-0.5 rounded bg-slate-900 text-amber-300">NUXT_PUBLIC_SUPABASE_KEY</code>
          no arquivo <code class="px-1 py-0.5 rounded bg-slate-900">.env</code> para conectar ao Supabase Auth.
        </div>

        <div
          v-if="deactivatedBanner"
          class="rounded-xl bg-amber-500/15 border border-amber-500/40 p-3.5 text-xs text-amber-200 leading-relaxed"
        >
          Sua conta foi desativada com sucesso. Seus dados permanecem preservados no banco.
        </div>

        <!-- Card principal -->
        <div class="rounded-3xl bg-slate-900 border border-slate-800 p-6 md:p-8 shadow-2xl login-card">
          <!-- Estado 1: Recuperar senha -->
          <div v-if="isRecoveryMode" class="space-y-5">
            <div class="space-y-1">
              <h2 class="text-2xl font-extrabold tracking-wide text-slate-50">
                RECUPERAR SENHA
              </h2>
              <p class="text-slate-400 text-xs uppercase tracking-wider font-bold">
                Insira seu e-mail para receber o código e o link de redefinição
              </p>
            </div>

            <form class="space-y-4" @submit.prevent="handleRequestRecovery">
              <div class="space-y-1.5">
                <label
                  for="recovery-email"
                  class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                >
                  E-mail cadastrado *
                </label>
                <input
                  id="recovery-email"
                  v-model="recoveryEmail"
                  type="email"
                  autocomplete="email"
                  inputmode="email"
                  required
                  placeholder="seu@email.com"
                  :disabled="loading"
                  class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
                />
              </div>

              <div
                v-if="errorMsg"
                class="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl text-red-200 text-xs font-bold text-center animate-shake"
                role="alert"
              >
                ⚠️ {{ errorMsg }}
              </div>

              <div
                v-if="successMsg"
                class="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs font-bold text-center"
              >
                ✅ {{ successMsg }}
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="w-full min-h-13 rounded-2xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base tracking-wider uppercase transition disabled:opacity-50"
              >
                Enviar e-mail de recuperação
              </button>
            </form>

            <div class="border-t border-slate-800 pt-5 text-center">
              <button
                type="button"
                class="min-h-12 px-4 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition"
                @click="isRecoveryMode = false; errorMsg = ''; successMsg = ''"
              >
                Voltar para o login
              </button>
            </div>
          </div>

          <!-- Estado 2: Verificar código OTP (8 dígitos) -->
          <div v-else-if="isOtpMode" class="space-y-5">
            <div class="space-y-1">
              <h2 class="text-2xl font-extrabold tracking-wide text-slate-50">
                VERIFICAR CÓDIGO
              </h2>
              <p class="text-slate-400 text-xs uppercase tracking-wider font-bold">
                Digite o código de 8 dígitos enviado para seu e-mail
              </p>
            </div>

            <form class="space-y-4" @submit.prevent="handleVerifyOtp">
              <div class="space-y-1.5">
                <label
                  for="otp-code"
                  class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                >
                  Código de 8 dígitos *
                </label>
                <input
                  id="otp-code"
                  v-model="otpCode"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  required
                  maxlength="8"
                  :disabled="loading"
                  class="w-full min-h-14 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-slate-50 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition text-center font-bold otp-input-premium"
                />
              </div>

              <div
                v-if="errorMsg"
                class="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl text-red-200 text-xs font-bold text-center animate-shake"
                role="alert"
              >
                ⚠️ {{ errorMsg }}
              </div>

              <div
                v-if="successMsg"
                class="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs font-bold text-center"
              >
                ✅ {{ successMsg }}
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="w-full min-h-13 rounded-2xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base tracking-wider uppercase transition disabled:opacity-50"
              >
                Verificar código
              </button>
            </form>

            <div class="border-t border-slate-800 pt-5 text-center">
              <button
                type="button"
                class="min-h-12 px-4 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition"
                @click="isOtpMode = false; errorMsg = ''; successMsg = ''"
              >
                Voltar
              </button>
            </div>
          </div>

          <!-- Estado 3: Login / Criar Conta -->
          <div v-else>
            <div class="mb-6 space-y-1">
              <h2 class="text-2xl font-extrabold tracking-wide text-slate-50">
                {{ isLoginMode ? 'ACESSAR CONTA' : 'CRIAR CONTA' }}
              </h2>
              <p class="text-slate-400 text-xs uppercase tracking-wider font-bold">
                {{
                  isLoginMode
                    ? 'Seu diário de bordo multi-veículo na estrada'
                    : 'Cadastre-se para gerenciar seus veículos'
                }}
              </p>
            </div>

            <form class="space-y-4" @submit.prevent="handleSubmit">
              <div v-if="!isLoginMode" class="space-y-1.5">
                <label
                  for="nome"
                  class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                >
                  Seu Nome
                </label>
                <input
                  id="nome"
                  v-model="form.nome"
                  type="text"
                  autocomplete="name"
                  placeholder="Seu nome"
                  :disabled="loading"
                  class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
                />
              </div>

              <div class="space-y-1.5">
                <label
                  for="email"
                  class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                >
                  {{ isLoginMode ? 'E-mail cadastrado *' : 'Seu E-mail *' }}
                </label>
                <input
                  id="email"
                  v-model="form.email"
                  type="email"
                  autocomplete="email"
                  inputmode="email"
                  required
                  placeholder="seu@email.com"
                  :disabled="loading"
                  class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
                />
              </div>

              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <label
                    for="password"
                    class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                  >
                    Sua Senha *
                  </label>
                  <button
                    v-if="isLoginMode"
                    type="button"
                    class="text-xs font-bold text-slate-400 hover:text-cyan-400 transition"
                    @click="isRecoveryMode = true; errorMsg = ''; successMsg = ''; recoveryEmail = form.email"
                  >
                    Esqueceu a senha?
                  </button>
                </div>
                <input
                  id="password"
                  v-model="form.password"
                  type="password"
                  :autocomplete="isLoginMode ? 'current-password' : 'new-password'"
                  required
                  placeholder="••••••••"
                  :disabled="loading"
                  class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
                />
              </div>

              <div v-if="!isLoginMode" class="space-y-1.5">
                <label
                  for="confirm-password"
                  class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
                >
                  Confirmar Senha *
                </label>
                <input
                  id="confirm-password"
                  v-model="form.confirmPassword"
                  type="password"
                  autocomplete="new-password"
                  required
                  placeholder="••••••••"
                  :disabled="loading"
                  class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
                />
              </div>

              <div
                v-if="errorMsg"
                class="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl text-red-200 text-xs font-bold text-center animate-shake"
                role="alert"
              >
                ⚠️ {{ errorMsg }}
              </div>

              <div
                v-if="successMsg"
                class="p-3.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs font-bold text-center"
              >
                ✅ {{ successMsg }}
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="w-full min-h-13 rounded-2xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base tracking-wider uppercase transition disabled:opacity-50"
              >
                {{ isLoginMode ? 'ENTRAR AGORA' : 'CRIAR MINHA CONTA' }}
              </button>
            </form>

            <div class="mt-6 border-t border-slate-800 pt-5 text-center space-y-2">
              <button
                type="button"
                class="min-h-12 px-4 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition"
                @click="toggleMode"
              >
                {{ isLoginMode ? 'NÃO TEM CONTA? CRIAR CONTA' : 'JÁ POSSUI CONTA? FAÇA LOGIN' }}
              </button>
              <div>
                <NuxtLink
                  to="/bem-vindo"
                  class="inline-flex items-center justify-center min-h-10 px-3 text-xs font-semibold text-slate-500 hover:text-cyan-300 transition"
                >
                  ← Conhecer o Meus Veículos
                </NuxtLink>
              </div>
            </div>
          </div>
        </div>

        <p class="text-center text-xs text-slate-500 px-4">
          Meus Veículos · Dados isolados por conta com Row Level Security (Supabase)
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.animate-shake {
  animation: shake 0.5s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
}

@keyframes shake {
  10%,
  90% {
    transform: translate3d(-1px, 0, 0);
  }
  20%,
  80% {
    transform: translate3d(2px, 0, 0);
  }
  30%,
  50%,
  70% {
    transform: translate3d(-4px, 0, 0);
  }
  40%,
  60% {
    transform: translate3d(4px, 0, 0);
  }
}

.otp-input-premium {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 2rem;
  letter-spacing: 0.7ch;
  padding-left: 0.7ch;
  padding-right: 0;
  background-image: repeating-linear-gradient(
    90deg,
    rgba(148, 163, 184, 0.35) 0,
    rgba(148, 163, 184, 0.35) 1ch,
    transparent 0,
    transparent 1.7ch
  );
  background-position: bottom 12px center;
  background-size: 12.9ch 2px;
  background-repeat: no-repeat;
}

.otp-input-premium:focus {
  background-image: repeating-linear-gradient(
    90deg,
    #22d3ee 0,
    #22d3ee 1ch,
    transparent 0,
    transparent 1.7ch
  );
}

@media (max-width: 640px) {
  .otp-input-premium {
    font-size: 1.45rem;
    letter-spacing: 0.5ch;
    padding-left: 0.5ch;
    background-image: repeating-linear-gradient(
      90deg,
      rgba(148, 163, 184, 0.35) 0,
      rgba(148, 163, 184, 0.35) 1ch,
      transparent 0,
      transparent 1.5ch
    );
    background-size: 11.5ch 2px;
  }

  .otp-input-premium:focus {
    background-image: repeating-linear-gradient(
      90deg,
      #22d3ee 0,
      #22d3ee 1ch,
      transparent 0,
      transparent 1.5ch
    );
  }
}

@media (max-height: 740px) {
  .mobile-branding {
    margin-bottom: 0.25rem;
  }

  .login-card {
    padding: 1.25rem;
  }
}

@media (max-height: 600px) {
  .mobile-branding {
    display: none;
  }

  .login-card {
    padding: 1rem;
  }
}
</style>
