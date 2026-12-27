<script setup lang="ts">
import { AlertTriangle, BookOpen, CheckCircle2, Info, ShieldAlert, ShieldCheck, X } from 'lucide-vue-next'
import { CFMOTO_WARRANTY_GUIDE } from '~/utils/warrantyBooklet'

defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

function close() {
  emit('update:modelValue', false)
}

function getPackageClass(codigo: 'A' | 'B' | 'C' | '40k'): string {
  switch (codigo) {
    case 'A':
      return 'border-emerald-500/45 bg-emerald-500/10'
    case 'B':
      return 'border-sky-500/45 bg-sky-500/10'
    case 'C':
      return 'border-amber-500/45 bg-amber-500/10'
    default:
      return 'border-slate-700 bg-slate-950'
  }
}

function getPackageBadgeClass(codigo: 'A' | 'B' | 'C' | '40k'): string {
  switch (codigo) {
    case 'A':
      return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
    case 'B':
      return 'bg-sky-500/20 border-sky-400/50 text-sky-300'
    case 'C':
      return 'bg-amber-500/20 border-amber-400/50 text-amber-300'
    default:
      return 'bg-slate-800 border-slate-600 text-slate-200'
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Regras da Garantia CFMOTO"
    >
      <div class="w-full max-w-lg lg:max-w-3xl rounded-3xl bg-slate-900 border border-slate-800 p-4 sm:p-6 space-y-5 shadow-2xl my-auto">
        <!-- Cabeçalho -->
        <div class="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div class="space-y-0.5 min-w-0">
            <h2 class="text-lg font-extrabold text-slate-50 flex items-center gap-2">
              <BookOpen class="w-5 h-5 text-cyan-400 shrink-0" />
              {{ CFMOTO_WARRANTY_GUIDE.titulo }}
            </h2>
            <p class="text-xs text-slate-400">
              Consulta rápida offline baseada no Termo oficial (págs. 02–16)
            </p>
          </div>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
            aria-label="Fechar guia da garantia"
            @click="close"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Prazos principais -->
        <section class="space-y-2">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <ShieldCheck class="w-4 h-4" />
            Prazos &amp; Regras Principais
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              v-for="item in CFMOTO_WARRANTY_GUIDE.prazos"
              :key="item.label"
              class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-1"
            >
              <span class="block text-[11px] text-slate-400 font-semibold">{{ item.label }}</span>
              <strong class="block text-sm font-extrabold text-slate-50">{{ item.valor }}</strong>
              <p class="text-[11px] text-slate-400 leading-relaxed">{{ item.detalhe }}</p>
            </div>
          </div>
        </section>

        <!-- Tabela Pacotes A, B, C e 40k -->
        <section class="space-y-2">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            Itens de Troca Programada (Pág. 12)
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              v-for="pac in CFMOTO_WARRANTY_GUIDE.pacotes"
              :key="pac.codigo"
              class="rounded-2xl border p-3 space-y-2"
              :class="getPackageClass(pac.codigo)"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase"
                  :class="getPackageBadgeClass(pac.codigo)"
                >
                  {{ pac.titulo }}
                </span>
              </div>
              <p class="text-[11px] text-slate-300 leading-snug font-semibold">
                {{ pac.periodos }}
              </p>
              <ul class="space-y-1 text-xs text-slate-200">
                <li v-for="line in pac.itens" :key="line" class="flex items-start gap-1.5">
                  <CheckCircle2 class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{{ line }}</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <!-- Uso Severo -->
        <section class="rounded-2xl bg-amber-500/10 border border-amber-500/40 p-3.5 space-y-2">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <AlertTriangle class="w-4 h-4 shrink-0" />
            7 Critérios Oficiais de Uso Severo (reduzir intervalos pela metade)
          </h3>
          <ul class="space-y-1 text-xs text-amber-100 leading-relaxed">
            <li v-for="crit in CFMOTO_WARRANTY_GUIDE.usoSevero" :key="crit">
              • {{ crit }}
            </li>
          </ul>
        </section>

        <!-- Perda de Garantia & Não Cobertos -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <section class="rounded-2xl bg-red-500/10 border border-red-500/35 p-3.5 space-y-2">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-red-300 flex items-center gap-1.5">
              <ShieldAlert class="w-4 h-4 shrink-0" />
              O que cancela a garantia
            </h3>
            <ul class="space-y-1 text-xs text-red-100 leading-relaxed">
              <li v-for="item in CFMOTO_WARRANTY_GUIDE.perdaGarantia" :key="item">
                • {{ item }}
              </li>
            </ul>
          </section>

          <section class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-300">
              Itens não cobertos pela garantia
            </h3>
            <ul class="space-y-1 text-xs text-slate-300 leading-relaxed">
              <li v-for="item in CFMOTO_WARRANTY_GUIDE.naoCobertos" :key="item">
                • {{ item }}
              </li>
            </ul>
          </section>
        </div>

        <!-- Observação sobre regra de tempo no app -->
        <div class="rounded-xl bg-slate-950 border border-cyan-500/35 px-3.5 py-2.5 text-[11px] text-cyan-200 flex items-start gap-2 leading-relaxed">
          <Info class="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>{{ CFMOTO_WARRANTY_GUIDE.observacaoTempo }}</span>
        </div>

        <button
          type="button"
          class="w-full min-h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-extrabold text-xs uppercase tracking-wider"
          @click="close"
        >
          Fechar
        </button>
      </div>
    </div>
  </Teleport>
</template>

