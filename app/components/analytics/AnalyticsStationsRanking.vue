<script setup lang="ts">
import { MapPin } from 'lucide-vue-next'
import type { StationRankingItem } from '~/utils/fuelAnalytics'

defineProps<{
  stations: StationRankingItem[]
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
      <MapPin class="w-4 h-4 text-amber-400" />
      <h3 class="text-sm font-bold text-slate-100">
        Ranking de Postos
      </h3>
    </div>

    <div
      v-if="stations.length === 0"
      class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center"
    >
      Informe o nome do posto nos lançamentos para acompanhar preço médio e rendimento por rede.
    </div>

    <ul v-else class="space-y-2">
      <li
        v-for="(station, idx) in stations"
        :key="station.name"
        class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1.5"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-6 h-6 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-extrabold text-cyan-300 flex items-center justify-center shrink-0 tabular-nums">
              {{ idx + 1 }}
            </span>
            <span class="text-sm font-bold text-slate-100 truncate">
              {{ station.name }}
            </span>
          </div>
          <span class="text-xs font-semibold text-slate-400 tabular-nums shrink-0">
            {{ station.visits }} visita{{ station.visits === 1 ? '' : 's' }}
          </span>
        </div>

        <div class="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div>
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">Preço médio</span>
            <strong class="text-slate-100">
              {{ station.avgPricePerLiter !== null ? `R$ ${fmt(station.avgPricePerLiter, 3)}` : '—' }}
            </strong>
          </div>
          <div>
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">Rendimento</span>
            <strong class="text-emerald-300">
              {{ station.avgKmPorL !== null ? `${fmt(station.avgKmPorL, 2)} km/L` : '—' }}
            </strong>
          </div>
          <div class="text-right">
            <span class="block text-[10px] text-slate-500 uppercase font-semibold">Total gasto</span>
            <strong class="text-amber-300">{{ currencyFormatter.format(station.totalGasto) }}</strong>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

