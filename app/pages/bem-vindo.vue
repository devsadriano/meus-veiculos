<script setup lang="ts">
import {
  ArrowRight,
  BarChart3,
  Bike,
  Camera,
  Check,
  Fuel,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
  WifiOff,
} from 'lucide-vue-next'

definePageMeta({
  layout: false,
})

const user = useSupabaseUser()

watch(
  () => user.value?.sub,
  (uid) => {
    if (uid) {
      void navigateTo('/', { replace: true })
    }
  },
  { immediate: true },
)

const steps = [
  {
    number: '1',
    title: 'Cadastre seus veículos',
    description: 'Motos e carros com tanque, reserva, calibragem de pneus e combustíveis aceitos.',
    icon: Bike,
  },
  {
    number: '2',
    title: 'Anexe bomba e painel',
    description: 'Envie até 2 fotos em qualquer ordem — ou preencha manual em segundos, mesmo offline.',
    icon: Camera,
  },
  {
    number: '3',
    title: 'Veja consumo real e IA',
    description: 'Cálculo automático com tanque parcial, histórico completo, gráficos e Assistente IA.',
    icon: BarChart3,
  },
] as const

const highlights = [
  {
    title: 'Funciona sem internet no posto',
    description: 'Registros e fotos ficam salvos na fila local (IndexedDB) e sincronizam automaticamente quando o sinal voltar.',
    icon: WifiOff,
  },
  {
    title: 'Instalável como App (PWA)',
    description: 'Abra direto da tela inicial do celular no Android ou iPhone com tema escuro de alto contraste para sol forte.',
    icon: Smartphone,
  },
  {
    title: 'Cálculos exatos, zero chute',
    description: 'A IA lê os números da foto; médias em km/L, custo por km, parciais e falta de painel são calculados localmente.',
    icon: Sparkles,
  },
  {
    title: 'Privacidade e dados isolados',
    description: 'Cada conta acessa apenas os próprios veículos e fotos privadas protegidas por Row Level Security (Supabase).',
    icon: Lock,
  },
] as const

const freeFeatures = [
  'Veículos ilimitados (motos e carros)',
  'Registros manuais e fila offline ilimitados',
  'Histórico, consumo km/L, R$/km e gráficos',
  '5 leituras de foto com IA (OCR) por dia',
  '10 perguntas ao Assistente IA por dia',
] as const

const proFeatures = [
  'Tudo do plano Grátis incluído',
  '40 leituras de foto com IA (OCR) por dia',
  '60 perguntas ao Assistente IA por dia',
  'Prioridade nos próximos módulos (Viagens e Manutenção)',
] as const

useHead({
  title: 'Meus Veículos — Diário de Bordo Multi-Veículo',
  meta: [
    {
      name: 'description',
      content:
        'Controle abastecimentos, consumo real km/L e custos de motos e carros no posto, com leitura por foto via IA e funcionamento offline.',
    },
  ],
})
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
    <!-- Barra superior -->
    <header class="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md pt-safe">
      <div class="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center shrink-0">
            <Fuel class="w-5 h-5 text-cyan-400" />
          </div>
          <div class="min-w-0">
            <span class="block font-extrabold text-sm sm:text-base tracking-tight text-slate-50 truncate">
              Meus Veículos
            </span>
            <span class="block text-[10px] font-bold uppercase tracking-wider text-cyan-400">
              Diário de Bordo
            </span>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <NuxtLink
            to="/login"
            class="min-h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/70 text-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center transition"
          >
            Entrar
          </NuxtLink>
          <NuxtLink
            to="/login?modo=cadastro"
            class="min-h-11 px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition"
          >
            Criar conta
          </NuxtLink>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- Hero -->
      <section class="relative overflow-hidden border-b border-slate-900">
        <div class="absolute -top-28 -left-20 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
        <div class="absolute -bottom-24 right-0 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div class="max-w-5xl mx-auto px-4 py-10 sm:py-16 grid gap-8 md:grid-cols-12 items-center relative z-10">
          <div class="md:col-span-7 space-y-5">
            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-xs font-bold">
              <Sparkles class="w-3.5 h-3.5" />
              Feito para o posto, estrada e offline-first
            </span>

            <h1 class="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-50 leading-[1.12]">
              Controle seus abastecimentos em segundos, até sem sinal.
            </h1>

            <p class="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Anexe as fotos da bomba e do painel em qualquer ordem. A IA preenche litros, preço, odômetro, pressão dos pneus e combustível — e o sistema calcula seu consumo real por veículo.
            </p>

            <div class="flex flex-col sm:flex-row gap-3 pt-1">
              <NuxtLink
                to="/login?modo=cadastro"
                class="min-h-13 px-6 rounded-2xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 transition"
              >
                Começar grátis
                <ArrowRight class="w-4 h-4" />
              </NuxtLink>
              <NuxtLink
                to="/login"
                class="min-h-13 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-bold text-base flex items-center justify-center transition"
              >
                Já tenho conta
              </NuxtLink>
            </div>
          </div>

          <!-- Cartão ilustrativo do painel -->
          <div class="md:col-span-5">
            <div class="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl">
              <div class="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div class="flex items-center gap-2.5">
                  <div class="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                    <Bike class="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <p class="text-sm font-extrabold text-slate-50">Minha Moto · 700cc</p>
                    <p class="text-[11px] text-slate-400">Tanque 20,0 L · Exemplo ilustrativo</p>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                  PWA Offline
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3">
                  <span class="text-[11px] font-semibold text-slate-400">Média geral</span>
                  <p class="text-lg font-extrabold text-emerald-300 tabular-nums mt-0.5">20,45 km/L</p>
                </div>
                <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3">
                  <span class="text-[11px] font-semibold text-slate-400">Custo médio</span>
                  <p class="text-lg font-extrabold text-amber-300 tabular-nums mt-0.5">R$ 0,39/km</p>
                </div>
              </div>

              <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-bold text-slate-200">Leitura automática por foto</span>
                  <div class="flex items-center gap-1">
                    <span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">Bomba</span>
                    <span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">Painel</span>
                  </div>
                </div>
                <p class="text-xs text-slate-400 tabular-nums">
                  15,42 L · R$ 6,190/L · Total R$ 95,45 · ODO 12.480 km
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Como funciona -->
      <section class="max-w-5xl mx-auto px-4 py-10 sm:py-14 space-y-6">
        <div class="space-y-1.5">
          <p class="text-xs font-bold uppercase tracking-widest text-cyan-400">
            Como funciona
          </p>
          <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-50">
            Do posto para o histórico em 3 passos
          </h2>
        </div>

        <div class="grid gap-3.5 md:grid-cols-3">
          <article
            v-for="step in steps"
            :key="step.number"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div class="flex items-center justify-between">
              <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                <component :is="step.icon" class="w-5 h-5 text-cyan-400" />
              </div>
              <span class="text-xs font-extrabold text-slate-500">PASSO {{ step.number }}</span>
            </div>
            <h3 class="text-base font-extrabold text-slate-50">
              {{ step.title }}
            </h3>
            <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {{ step.description }}
            </p>
          </article>
        </div>
      </section>

      <!-- Diferenciais -->
      <section class="border-y border-slate-900 bg-slate-900/40">
        <div class="max-w-5xl mx-auto px-4 py-10 sm:py-14 space-y-6">
          <div class="space-y-1.5">
            <p class="text-xs font-bold uppercase tracking-widest text-cyan-400">
              Por que usar
            </p>
            <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-50">
              Projetado para uso real na estrada
            </h2>
          </div>

          <div class="grid gap-3.5 sm:grid-cols-2">
            <article
              v-for="item in highlights"
              :key="item.title"
              class="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex items-start gap-3.5"
            >
              <div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center shrink-0">
                <component :is="item.icon" class="w-5 h-5 text-cyan-400" />
              </div>
              <div class="space-y-1">
                <h3 class="text-sm sm:text-base font-extrabold text-slate-50">
                  {{ item.title }}
                </h3>
                <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {{ item.description }}
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- Planos de acesso -->
      <section class="max-w-5xl mx-auto px-4 py-10 sm:py-14 space-y-6">
        <div class="space-y-1.5">
          <p class="text-xs font-bold uppercase tracking-widest text-cyan-400">
            Acesso e cotas
          </p>
          <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-50">
            Comece grátis e acompanhe seu uso de IA
          </h2>
          <p class="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Registros manuais e fila offline nunca são bloqueados. As cotas diárias protegem os recursos de Inteligência Artificial para todos os usuários.
          </p>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <!-- Plano Grátis -->
          <div class="rounded-3xl bg-slate-900 border border-cyan-500/50 p-6 flex flex-col justify-between space-y-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h3 class="text-xl font-extrabold text-slate-50">Plano Grátis</h3>
                  <p class="text-xs text-slate-400">Ideal para uso pessoal e dia a dia</p>
                </div>
                <span class="px-3 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-sm font-extrabold">
                  R$ 0
                </span>
              </div>

              <ul class="space-y-2.5 text-xs sm:text-sm text-slate-200">
                <li v-for="feat in freeFeatures" :key="feat" class="flex items-start gap-2">
                  <Check class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{{ feat }}</span>
                </li>
              </ul>
            </div>

            <NuxtLink
              to="/login?modo=cadastro"
              class="w-full min-h-12 px-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            >
              Criar conta grátis
              <ArrowRight class="w-4 h-4" />
            </NuxtLink>
          </div>

          <!-- Plano Pro -->
          <div class="rounded-3xl bg-slate-900 border border-slate-800 p-6 flex flex-col justify-between space-y-5">
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <h3 class="text-xl font-extrabold text-slate-50">Plano Pro</h3>
                  <p class="text-xs text-slate-400">Para quem roda muito e usa IA todo dia</p>
                </div>
                <span class="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
                  Em breve
                </span>
              </div>

              <ul class="space-y-2.5 text-xs sm:text-sm text-slate-300">
                <li v-for="feat in proFeatures" :key="feat" class="flex items-start gap-2">
                  <Check class="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{{ feat }}</span>
                </li>
              </ul>
            </div>

            <div class="w-full min-h-12 px-4 rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 font-bold text-xs sm:text-sm flex items-center justify-center gap-2">
              <ShieldCheck class="w-4 h-4 text-amber-300" />
              Liberado inicialmente para contas convidadas
            </div>
          </div>
        </div>
      </section>

      <!-- Guia rápido de instalação PWA -->
      <section class="max-w-5xl mx-auto px-4 pb-12">
        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-5 grid gap-4 sm:grid-cols-2">
          <div class="space-y-1">
            <h3 class="text-sm font-extrabold text-cyan-300">
              Instalar no Android (Chrome)
            </h3>
            <p class="text-xs text-slate-300 leading-relaxed">
              Acesse o app após criar sua conta, toque no menu <strong>⋮</strong> do navegador e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
            </p>
          </div>
          <div class="space-y-1">
            <h3 class="text-sm font-extrabold text-amber-300">
              Instalar no iPhone (Safari)
            </h3>
            <p class="text-xs text-slate-300 leading-relaxed">
              Abra no Safari, toque no botão <strong>Compartilhar</strong> e selecione <strong>Adicionar à Tela de Início</strong> para usar em tela cheia como app nativo.
            </p>
          </div>
        </div>
      </section>
    </main>

    <!-- Rodapé -->
    <footer class="border-t border-slate-900 py-6 px-4 pb-safe">
      <div class="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
        <span>Meus Veículos · Dados isolados por usuário com Row Level Security</span>
        <div class="flex items-center gap-4">
          <NuxtLink to="/login" class="hover:text-cyan-400 transition">
            Entrar
          </NuxtLink>
          <NuxtLink to="/login?modo=cadastro" class="hover:text-cyan-400 transition">
            Criar conta
          </NuxtLink>
        </div>
      </div>
    </footer>
  </div>
</template>

