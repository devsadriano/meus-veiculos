<script setup lang="ts">
import { Fuel } from 'lucide-vue-next'

definePageMeta({
  layout: false,
})

const supabase = useSupabaseClient()

const loading = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

const form = reactive({
  password: '',
  confirmPassword: '',
})

function translateUpdateError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('should be different')) {
    return 'A nova senha deve ser diferente da senha anterior.'
  }
  if (lower.includes('at least 6 characters')) {
    return 'A senha deve ter pelo menos 6 caracteres.'
  }
  if (lower.includes('rate limit')) {
    return 'Muitas solicitações enviadas. Aguarde alguns minutos antes de tentar novamente.'
  }
  return message || 'Erro ao redefinir a senha.'
}

async function handleSubmit() {
  errorMsg.value = ''
  successMsg.value = ''

  if (form.password !== form.confirmPassword) {
    errorMsg.value = 'As senhas não coincidem.'
    return
  }

  if (form.password.length < 6) {
    errorMsg.value = 'A senha deve ter pelo menos 6 caracteres.'
    return
  }

  loading.value = true
  try {
    const { error } = await supabase.auth.updateUser({
      password: form.password,
    })

    if (error) {
      throw error
    }

    successMsg.value = 'Senha alterada com sucesso! Redirecionando...'
    setTimeout(() => {
      void navigateTo('/', { replace: true })
    }, 1500)
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Erro ao redefinir a senha.'
    errorMsg.value = translateUpdateError(raw)
  } finally {
    loading.value = false
  }
}

useHead({
  title: 'Meus Veículos | Alterar Senha',
  meta: [
    { name: 'description', content: 'Crie uma nova senha para sua conta no Meus Veículos.' },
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
            ATUALIZANDO SENHA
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
      <div class="relative z-10 text-center space-y-5 flex flex-col items-center max-w-sm">
        <div class="w-28 h-28 rounded-3xl bg-slate-950 border border-slate-700 shadow-2xl flex items-center justify-center">
          <img src="/favicon.svg" alt="Meus Veículos" class="w-20 h-20" />
        </div>
        <h1 class="text-4xl font-extrabold tracking-tight text-slate-50">
          Meus Veículos
        </h1>
        <p class="text-cyan-400 font-bold text-xs tracking-widest uppercase">
          Segurança da Conta
        </p>
      </div>
    </div>

    <!-- Coluna direita: formulário -->
    <div class="w-full md:w-1/2 min-h-dvh flex items-center justify-center p-4 md:p-6 pt-safe pb-safe relative">
      <div class="w-full max-w-md space-y-6">
        <div class="md:hidden text-center flex flex-col items-center space-y-2">
          <div class="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center">
            <Fuel class="w-8 h-8 text-cyan-400" />
          </div>
          <span class="text-xl font-extrabold text-slate-50">Meus Veículos</span>
        </div>

        <div class="rounded-3xl bg-slate-900 border border-slate-800 p-6 md:p-8 shadow-2xl space-y-6">
          <div class="space-y-1">
            <h2 class="text-2xl font-extrabold tracking-wide text-slate-50">
              CRIAR NOVA SENHA
            </h2>
            <p class="text-slate-400 text-xs uppercase tracking-wider font-bold">
              Escolha uma nova senha forte para sua conta
            </p>
          </div>

          <form class="space-y-4" @submit.prevent="handleSubmit">
            <div class="space-y-1.5">
              <label
                for="new-password"
                class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
              >
                Nova Senha *
              </label>
              <input
                id="new-password"
                v-model="form.password"
                type="password"
                autocomplete="new-password"
                required
                placeholder="••••••••"
                :disabled="loading"
                class="w-full min-h-13 px-4 rounded-2xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:border-cyan-400 transition"
              />
            </div>

            <div class="space-y-1.5">
              <label
                for="confirm-new-password"
                class="block text-xs font-bold uppercase tracking-wider text-cyan-400"
              >
                Confirmar Nova Senha *
              </label>
              <input
                id="confirm-new-password"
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
              Definir nova senha
            </button>
          </form>
        </div>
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
</style>

