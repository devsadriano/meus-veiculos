<script setup lang="ts">
import { Award } from 'lucide-vue-next'
import type { VehicleAnalyticsResult } from '~/utils/fuelAnalytics'

defineProps<{
  records: VehicleAnalyticsResult['records']
}>()

function fmt(val: number, decimals = 2): string {
  return val.toFixed(decimals).replace('.', ',')
}
</script>

<template>
  <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <div class="flex items-center gap-2">
      <Award class="w-4 h-4 text-amber-400" />
      <h3 class="text-sm font-bold text-slate-100">
        Recordes &amp; Extremos
      </h3>
    </div>

    <div
      v-if="!records.bestConsumption && !records.lowestPrice"
      class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center"
    >
      Sem registros suficientes neste filtro para calcular recordes.
    </div>

    <div v-else class="space-y-2.5">
      <div class="grid grid-cols-2 gap-2.5">
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
          <span class="block text-[11px] font-bold uppercase tracking-wide text-emerald-400">
            Melhor consumo
          </span>
          <p class="text-base font-extrabold text-emerald-300 tabular-nums">
            {{ records.bestConsumption ? `${fmt(records.bestConsumption.value, 2)} km/L` : '—' }}
          </p>
          <p v-if="records.bestConsumption" class="text-[11px] text-slate-400 truncate">
            {{ records.bestConsumption.dateLabel }} · {{ records.bestConsumption.station }}
          </p>
        </div>

        <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
          <span class="block text-[11px] font-bold uppercase tracking-wide text-amber-400">
            Pior consumo
          </span>
          <p class="text-base font-extrabold text-amber-300 tabular-nums">
            {{ records.worstConsumption ? `${fmt(records.worstConsumption.value, 2)} km/L` : '—' }}
          </p>
          <p v-if="records.worstConsumption" class="text-[11px] text-slate-400 truncate">
            {{ records.worstConsumption.dateLabel }} · {{ records.worstConsumption.station }}
          </p>
        </div>

        <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
          <span class="block text-[11px] font-bold uppercase tracking-wide text-cyan-400">
            Menor preço/L
          </span>
          <p class="text-base font-extrabold text-cyan-300 tabular-nums">
            {{ records.lowestPrice ? `R$ ${fmt(records.lowestPrice.value, 3)}` : '—' }}
          </p>
          <p v-if="records.lowestPrice" class="text-[11px] text-slate-400 truncate">
            {{ records.lowestPrice.dateLabel }} · {{ records.lowestPrice.station }}
          </p>
        </div>

        <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">
          <span class="block text-[11px] font-bold uppercase tracking-wide text-red-400">
            Maior preço/L
          </span>
          <p class="text-base font-extrabold text-red-300 tabular-nums">
            {{ records.highestPrice ? `R$ ${fmt(records.highestPrice.value, 3)}` : '—' }}
          </p>
          <p v-if="records.highestPrice" class="text-[11px] text-slate-400 truncate">
            {{ records.highestPrice.dateLabel }} · {{ records.highestPrice.station }}
          </p>
        </div>
      </div>

      <div
        v-if="records.longestTrip"
        class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-3"
      >
        <div class="min-w-0">
          <span class="block text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Maior distância em 1 trecho
          </span>
          <span class="block text-[11px] text-slate-400 truncate">
            {{ records.longestTrip.dateLabel }} · {{ records.longestTrip.station }}
          </span>
        </div>
        <span class="text-base font-extrabold text-slate-100 tabular-nums shrink-0">
          +{{ Math.round(records.longestTrip.value).toLocaleString('pt-BR') }} km
        </span>
      </div>
    </div>
  </section>
</template>

