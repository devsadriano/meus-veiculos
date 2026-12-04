<script setup lang="ts">
import { Compass, Gauge, TrendingDown, TrendingUp } from 'lucide-vue-next'
import type { VehicleAnalyticsResult } from '~/utils/fuelAnalytics'

defineProps<{
  analytics: VehicleAnalyticsResult
  tankLiters: number
  reserveLiters: number | null
}>()

function formatDecimal(val: number | null, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) {
    return '—'
  }
  return val.toFixed(decimals).replace('.', ',')
}
</script>

<template>
  <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <div class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
          <Gauge class="w-4 h-4 text-cyan-400" />
          Eficiência Real
        </div>
        <div class="mt-1 flex items-baseline gap-2.5 flex-wrap">
          <span class="text-3xl font-extrabold text-cyan-300 tabular-nums">
            {{ analytics.mediaKmPorL !== null ? `${formatDecimal(analytics.mediaKmPorL, 2)} km/L` : '—' }}
          </span>
          <span
            v-if="analytics.mediaLPor100Km !== null"
            class="text-sm font-bold text-slate-300 tabular-nums"
          >
            ({{ formatDecimal(analytics.mediaLPor100Km, 2) }} L/100km)
          </span>
        </div>
      </div>

      <span
        v-if="analytics.tendenciaKmPorL !== null"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold tabular-nums shrink-0 border"
        :class="
          analytics.tendenciaKmPorL >= 0
            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
        "
        title="Comparação dos últimos 3 abastecimentos válidos vs média do período"
      >
        <TrendingUp v-if="analytics.tendenciaKmPorL >= 0" class="w-3.5 h-3.5" />
        <TrendingDown v-else class="w-3.5 h-3.5" />
        {{ analytics.tendenciaKmPorL >= 0 ? '+' : '' }}{{ formatDecimal(analytics.tendenciaKmPorL, 2) }}
      </span>
    </div>

    <!-- Autonomia estimada -->
    <div class="grid grid-cols-2 gap-2.5">
      <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5">
        <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          <Compass class="w-3.5 h-3.5 text-cyan-400" />
          Autonomia total
        </div>
        <p class="mt-1 text-base font-extrabold text-slate-100 tabular-nums">
          {{ analytics.autonomiaTotalKm !== null ? `~${Math.round(analytics.autonomiaTotalKm).toLocaleString('pt-BR')} km` : '—' }}
        </p>
        <p class="text-[11px] text-slate-500 tabular-nums">
          Tanque de {{ formatDecimal(tankLiters, 1) }} L
        </p>
      </div>

      <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5">
        <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          <Compass class="w-3.5 h-3.5 text-amber-400" />
          Até a reserva
        </div>
        <p class="mt-1 text-base font-extrabold text-amber-300 tabular-nums">
          {{ analytics.autonomiaAteReservaKm !== null ? `~${Math.round(analytics.autonomiaAteReservaKm).toLocaleString('pt-BR')} km` : '—' }}
        </p>
        <p class="text-[11px] text-slate-500 tabular-nums">
          <template v-if="reserveLiters !== null">
            Útil {{ formatDecimal(Math.max(0, tankLiters - reserveLiters), 1) }} L (res. {{ formatDecimal(reserveLiters, 1) }} L)
          </template>
          <template v-else>
            Reserva não informada
          </template>
        </p>
      </div>
    </div>
  </section>
</template>

