<script setup lang="ts">
import { AlertTriangle, CheckCircle2, LoaderCircle } from 'lucide-vue-next'

definePageMeta({
  layout: false,
})

const supabase = useSupabaseClient()
const user = useSupabaseUser()
const route = useRoute()
const redirectCookie = useSupabaseCookieRedirect()

const status = ref<'loading' | 'success' | 'error'>('loading')
const errorDetail = ref('')

function resolveTargetPath(): string {
  if (route.query.type === 'recovery') {
    return '/alterar-senha'
  }
  return redirectCookie.pluck() || '/'
}

function succeedAndRedirect() {
  if (status.value === 'success') {
    return
  }
  status.value = 'success'
  const target = resolveTargetPath()
  setTimeout(() => {
    void navigateTo(target, { replace: true })
  }, 800)
}

watch(
  () => user.value?.sub,
  (uid) => {
    if (uid && status.value === 'loading') {
      succeedAndRedirect()
    }
  },
  { immediate: true },
)

onMounted(async () => {
  if (status.value !== 'loading') {
    return
  }

  const code = typeof route.query.code === 'string' ? route.query.code : undefined

  if (code) {
    try {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) {
        if (user.value?.sub) {
          succeedAndRedirect()
          return
        }

        if (error.message.includes('code verifier') || error.message.includes('verifier')) {
          errorDetail.value =
            'Erro de navegador: o link foi aberto em um navegador diferente de onde você solicitou a recuperação. Copie o link completo e abra no mesmo navegador ou digite o código de 8 dígitos na tela de login.'
        } else {
          errorDetail.value = error.message
        }
        status.value = 'error'
      } else {
        succeedAndRedirect()
      }
    } catch (err) {
      if (user.value?.sub) {
        succeedAndRedirect()
        return
      }
      errorDetail.value = err instanceof Error ? err.message : 'Erro ao validar confirmação.'
      status.value = 'error'
    }
  } else {
    if (user.value?.sub) {
      succeedAndRedirect()
      return
    }

    setTimeout(() => {
      if (status.value === 'loading') {
        errorDetail.value = 'Nenhum código de confirmação encontrado na URL.'
        status.value = 'error'
      }
    }, 3000)
  }
})
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-50 flex items-center justify-center p-4 pt-safe pb-safe">
    <div class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-8 text-center space-y-4 shadow-2xl">
      <div v-if="status === 'loading'" class="space-y-3">
        <LoaderCircle class="w-12 h-12 text-cyan-400 animate-spin mx-auto" />
        <h1 class="text-xl font-extrabold tracking-wide text-slate-50">
          Confirmando acesso...
        </h1>
        <p class="text-sm text-slate-400">
          Aguarde um momento enquanto validamos sua sessão.
        </p>
      </div>

      <div v-else-if="status === 'success'" class="space-y-3">
        <CheckCircle2 class="w-12 h-12 text-emerald-400 mx-auto" />
        <h1 class="text-xl font-extrabold tracking-wide text-slate-50">
          E-mail verificado!
        </h1>
        <p class="text-sm text-slate-400">
          Redirecionando para o Diário de Bordo...
        </p>
      </div>

      <div v-else class="space-y-4">
        <AlertTriangle class="w-12 h-12 text-amber-400 mx-auto" />
        <div class="space-y-1.5">
          <h1 class="text-xl font-extrabold tracking-wide text-slate-50">
            A confirmação falhou
          </h1>
          <p class="text-sm text-slate-300 leading-relaxed">
            {{ errorDetail || 'O link pode ter expirado ou já foi utilizado.' }}
          </p>
        </div>
        <NuxtLink
          to="/login"
          class="inline-flex w-full min-h-13 items-center justify-center px-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm uppercase tracking-wider transition"
        >
          Voltar para o Login
        </NuxtLink>
      </div>
    </div>
  </div>
</template>
