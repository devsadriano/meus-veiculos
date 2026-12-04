<script setup lang="ts">
import { Droplets } from 'lucide-vue-next'
import type { FuelTypeBreakdown } from '~/utils/fuelAnalytics'

defineProps<{
  items: FuelTypeBreakdown[]
}>()

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function fmt(val: number | null, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) {
    return '—'
  }
  return val.toFixed(decimals).replace('.', ',')
}
</script>

<template>
  <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <div class="flex items-center gap-2">
      <Droplets class="w-4 h-4 text-cyan-400" />
      <h3 class="text-sm font-bold text-slate-100">
        Comparativo por Combustível
      </h3>
    </div>

    <div
      v-if="items.length === 0"
      class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center"
    >
      Nenhum abastecimento registrado neste filtro.
    </div>

    <ul v-else class="space-y-2.5">
      <li
        v-for="item in items"
        :key="item.key"
        class="rounded-xl bg-slate-950 border p-3 space-y-2"
        :class="item.isMostEconomical ? 'border-emerald-500/60' : 'border-slate-800'"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-sm font-bold text-slate-100 truncate">
              {{ item.label }}
            </span>
            <span
              v-if="item.isMostEconomical"
              class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold uppercase shrink-0"
            >
              Mais econômico
            </span>
          </div>

          <span class="text-xs font-bold text-slate-400 tabular-nums shrink-0">
            {{ Math.round(item.shareLitrosPct) }}% dos litros
          </span>
        </div>

        <!-- Barra proporcional -->
        <div class="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
          <div
            class="h-full rounded-full transition-all"
            :class="item.isMostEconomical ? 'bg-emerald-400' : item.key === 'nao_informado' ? 'bg-slate-600' : 'bg-cyan-400'"
            :style="{ width: `${Math.max(4, Math.min(100, Math.round(item.shareLitrosPct)))}%` }"
          />
        </div>

        <div class="grid grid-cols-3 gap-2 text-xs tabular-nums pt-0.5">
          <div>
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">Média</span>
            <strong class="text-cyan-300">
              {{ item.mediaKmPorL !== null ? `${fmt(item.mediaKmPorL, 2)} km/L` : '—' }}
            </strong>
          </div>
          <div>
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">Custo/km</span>
            <strong class="text-amber-300">
              {{ item.custoPorKm !== null ? `R$ ${fmt(item.custoPorKm, 2)}` : '—' }}
            </strong>
          </div>
          <div class="text-right">
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">{{ item.count }}x · Total</span>
            <strong class="text-slate-100">{{ currencyFormatter.format(item.totalGasto) }}</strong>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

