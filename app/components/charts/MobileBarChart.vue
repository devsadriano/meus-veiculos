<script setup lang="ts">
import type { MonthlyAggregate } from '~/utils/fuelAnalytics'

type BarMetric = 'gasto' | 'litros' | 'distancia'

const props = withDefaults(
  defineProps<{
    title: string
    items: MonthlyAggregate[]
    emptyText?: string
  }>(),
  {
    emptyText: 'Ainda não há dados mensais suficientes para este período.',
  },
)

const metric = ref<BarMetric>('gasto')
const selectedIndex = ref(0)

watch(
  () => props.items.length,
  (len) => {
    selectedIndex.value = len > 0 ? len - 1 : 0
  },
  { immediate: true },
)

const selectedItem = computed<MonthlyAggregate | null>(() => {
  if (props.items.length === 0) {
    return null
  }
  const idx = Math.min(Math.max(0, selectedIndex.value), props.items.length - 1)
  return props.items[idx] ?? null
})

function metricValue(item: MonthlyAggregate): number {
  if (metric.value === 'litros') {
    return item.totalLitros
  }
  if (metric.value === 'distancia') {
    return item.totalDistanciaKm
  }
  return item.totalGasto
}

const maxValue = computed(() => {
  const vals = props.items.map(metricValue)
  const max = vals.length > 0 ? Math.max(...vals) : 0
  return max > 0 ? max : 1
})

function barHeightPct(item: MonthlyAggregate): number {
  const val = metricValue(item)
  if (val <= 0) {
    return 4
  }
  return Math.max(8, Math.round((val / maxValue.value) * 100))
}

function formatCompactValue(item: MonthlyAggregate): string {
  const val = metricValue(item)
  if (metric.value === 'litros') {
    return `${val.toFixed(1).replace('.', ',')}L`
  }
  if (metric.value === 'distancia') {
    return `${Math.round(val).toLocaleString('pt-BR')}km`
  }
  return `R$${Math.round(val).toLocaleString('pt-BR')}`
}

const metricColorClass = computed(() => {
  if (metric.value === 'litros') {
    return 'bg-cyan-400'
  }
  if (metric.value === 'distancia') {
    return 'bg-emerald-400'
  }
  return 'bg-amber-400'
})

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})
</script>

<template>
  <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <div class="flex flex-col gap-2.5">
      <h3 class="text-sm font-bold text-slate-100">
        {{ title }}
      </h3>

      <!-- Pills de troca rápida -->
      <div class="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
        <button
          type="button"
          class="min-h-10 rounded-lg text-xs font-bold transition"
          :class="metric === 'gasto' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'"
          @click="metric = 'gasto'"
        >
          Gasto (R$)
        </button>
        <button
          type="button"
          class="min-h-10 rounded-lg text-xs font-bold transition"
          :class="metric === 'litros' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'"
          @click="metric = 'litros'"
        >
          Litros (L)
        </button>
        <button
          type="button"
          class="min-h-10 rounded-lg text-xs font-bold transition"
          :class="metric === 'distancia' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-slate-100'"
          @click="metric = 'distancia'"
        >
          Rodagem (km)
        </button>
      </div>
    </div>

    <div
      v-if="items.length === 0"
      class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center"
    >
      {{ emptyText }}
    </div>

    <template v-else>
      <!-- Cabeçalho de inspeção do mês selecionado -->
      <div
        v-if="selectedItem"
        class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 space-y-1"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-extrabold text-slate-100">
            {{ selectedItem.fullLabel }}
          </span>
          <span class="text-[11px] text-slate-400 tabular-nums">
            {{ selectedItem.count }} abastecimento{{ selectedItem.count === 1 ? '' : 's' }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
          <span class="text-amber-300 font-bold">
            {{ currencyFormatter.format(selectedItem.totalGasto) }}
          </span>
          <span class="text-cyan-300 font-bold">
            {{ selectedItem.totalLitros.toFixed(2).replace('.', ',') }} L
          </span>
          <span class="text-emerald-300 font-bold">
            {{ selectedItem.totalDistanciaKm.toLocaleString('pt-BR') }} km
          </span>
        </div>
      </div>

      <!-- Barras verticais com rolagem horizontal suave -->
      <div class="overflow-x-auto pb-1">
        <div class="flex items-end justify-between gap-2 min-w-full pt-4">
          <button
            v-for="(item, idx) in items"
            :key="item.key"
            type="button"
            class="flex-1 min-w-14 flex flex-col items-center gap-1.5 group focus:outline-none"
            @click="selectedIndex = idx"
          >
            <span
              class="text-[10px] font-bold tabular-nums transition"
              :class="idx === selectedIndex ? 'text-slate-50' : 'text-slate-400'"
            >
              {{ formatCompactValue(item) }}
            </span>

            <div class="w-full max-w-10 h-28 rounded-xl bg-slate-950 border border-slate-800 p-1 flex items-end justify-center">
              <div
                class="w-full rounded-lg transition-all duration-300"
                :class="[
                  metricColorClass,
                  idx === selectedIndex ? 'opacity-100' : 'opacity-45 group-hover:opacity-75',
                ]"
                :style="{ height: `${barHeightPct(item)}%` }"
              />
            </div>

            <span
              class="text-[11px] font-semibold tabular-nums"
              :class="idx === selectedIndex ? 'text-cyan-300' : 'text-slate-400'"
            >
              {{ item.label }}
            </span>
          </button>
        </div>
      </div>
    </template>
  </section>
</template>

