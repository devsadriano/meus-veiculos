<script setup lang="ts">
import { ArrowLeft, Calendar, Fuel, Warehouse } from 'lucide-vue-next'
import {
  ANALYTICS_PERIOD_OPTIONS,
  computeVehicleAnalytics,
  type AnalyticsPeriod,
} from '~/utils/fuelAnalytics'

const { activeVehicle, initialized: vehiclesInitialized } = useActiveVehicle()
const {
  calculatedItems,
  hasLoadedActiveVehicle,
  error: entriesError,
  hydrateEntriesFromCache,
  fetchEntries,
} = useFuelStats()

const selectedPeriod = ref<AnalyticsPeriod>('all')
const selectedFuelType = ref<string | null>(null)

watch(
  () => activeVehicle.value?.id,
  (vehicleId) => {
    selectedFuelType.value = null
    if (vehicleId) {
      hydrateEntriesFromCache(vehicleId)
      void fetchEntries(vehicleId)
    }
  },
  { immediate: true },
)

const analytics = computed(() => {
  const v = activeVehicle.value
  const vehicleInput = v
    ? {
        id: v.id,
        apelido: v.apelido,
        capacidade_tanque_litros: Number(v.capacidade_tanque_litros),
        reserva_litros: v.reserva_litros !== null ? Number(v.reserva_litros) : null,
      }
    : {
        id: 'none',
        apelido: 'Veículo',
        capacidade_tanque_litros: 20,
        reserva_litros: null,
      }

  return computeVehicleAnalytics(calculatedItems.value, vehicleInput, {
    period: selectedPeriod.value,
    fuelType: selectedFuelType.value,
  })
})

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

const priceBadgeText = computed(() => {
  const pct = analytics.value.priceVariationPct
  if (pct === null) {
    return null
  }
  const sign = pct >= 0 ? '+' : ''
  return `${sign}${pct.toFixed(1).replace('.', ',')}%`
})
</script>

<template>
  <div class="space-y-4">
    <!-- Cabeçalho -->
    <div class="flex items-center gap-3">
      <NuxtLink
        to="/"
        class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
        aria-label="Voltar para Abastecer"
      >
        <ArrowLeft class="w-5 h-5" />
      </NuxtLink>
      <div class="min-w-0">
        <h1 class="text-xl font-extrabold text-slate-50 truncate">
          Relatórios &amp; Gráficos
        </h1>
        <p class="text-xs text-slate-400 truncate">
          {{ activeVehicle ? `${activeVehicle.apelido} · ${activeVehicle.marca} ${activeVehicle.modelo}` : 'Selecione um veículo' }}
        </p>
      </div>
    </div>

    <!-- Skeleton inicial -->
    <div
      v-if="!vehiclesInitialized || (Boolean(activeVehicle) && !hasLoadedActiveVehicle && !entriesError)"
      class="space-y-3"
    >
      <div class="h-40 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      <div class="h-32 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      <div class="h-56 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
    </div>

    <!-- Sem veículo -->
    <section
      v-else-if="!activeVehicle"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-3"
    >
      <Warehouse class="w-8 h-8 text-cyan-400 mx-auto" />
      <p class="text-sm font-semibold text-slate-200">
        Cadastre um veículo na Garagem para acompanhar gráficos e estatísticas.
      </p>
      <NuxtLink
        to="/garagem"
        class="inline-flex min-h-12 px-5 rounded-xl bg-cyan-400 text-slate-950 font-extrabold text-sm items-center justify-center"
      >
        Ir para a Garagem
      </NuxtLink>
    </section>

    <template v-else>
      <div
        v-if="entriesError"
        class="rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm text-red-200"
      >
        {{ entriesError }}
      </div>

      <!-- Barra de filtros rápidos horizontais (mobile-first) -->
      <section class="space-y-2 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-4">
        <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
          <Calendar class="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          <button
            v-for="option in ANALYTICS_PERIOD_OPTIONS"
            :key="option.value"
            type="button"
            class="min-h-11 px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap transition shrink-0"
            :class="
              selectedPeriod === option.value
                ? 'bg-cyan-400 border-cyan-400 text-slate-950'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
            "
            @click="selectedPeriod = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <div
          v-if="analytics.availableFuelTypes.length > 1"
          class="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <Fuel class="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          <button
            type="button"
            class="min-h-10 px-3 rounded-xl border text-xs font-bold whitespace-nowrap transition shrink-0"
            :class="
              selectedFuelType === null
                ? 'bg-amber-400 border-amber-400 text-slate-950'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
            "
            @click="selectedFuelType = null"
          >
            Todos combustíveis
          </button>
          <button
            v-for="fuel in analytics.availableFuelTypes"
            :key="fuel.value"
            type="button"
            class="min-h-10 px-3 rounded-xl border text-xs font-bold whitespace-nowrap transition shrink-0"
            :class="
              selectedFuelType === fuel.value
                ? 'bg-amber-400 border-amber-400 text-slate-950'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
            "
            @click="selectedFuelType = fuel.value"
          >
            {{ fuel.label }}
          </button>
        </div>
      </section>

      <!-- Bloco A: Hero de Eficiência & Autonomia Real -->
      <AnalyticsEfficiencyHero
        :analytics="analytics"
        :tank-liters="Number(activeVehicle.capacidade_tanque_litros)"
        :reserve-liters="activeVehicle.reserva_litros !== null ? Number(activeVehicle.reserva_litros) : null"
      />

      <!-- Bloco B: Custos & Ritmo de Uso (estilo Drivvo) -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3">
        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Custo por km
          </p>
          <p class="mt-1 text-lg font-extrabold text-amber-300 tabular-nums">
            {{ analytics.custoMedioPorKm !== null ? `R$ ${fmt(analytics.custoMedioPorKm, 2)}/km` : '—' }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            Último: {{ analytics.ultimoCustoPorKm !== null ? `R$ ${fmt(analytics.ultimoCustoPorKm, 2)}/km` : '—' }}
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Gasto médio / mês
          </p>
          <p class="mt-1 text-lg font-extrabold text-slate-50 tabular-nums">
            {{ currencyFormatter.format(analytics.gastoMedioMensal) }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            Por vez: {{ analytics.gastoMedioPorAbastecimento !== null ? currencyFormatter.format(analytics.gastoMedioPorAbastecimento) : '—' }}
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Ritmo de rodagem
          </p>
          <p class="mt-1 text-lg font-extrabold text-emerald-300 tabular-nums">
            {{ analytics.kmPorMes !== null ? `${Math.round(analytics.kmPorMes).toLocaleString('pt-BR')} km/mês` : '—' }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            <template v-if="analytics.intervaloMedioDias !== null">
              Abastece a cada {{ Math.round(analytics.intervaloMedioDias) }} dias
            </template>
            <template v-else-if="analytics.kmPorDia !== null">
              {{ fmt(analytics.kmPorDia, 1) }} km/dia
            </template>
            <template v-else>
              Aguardando mais registros
            </template>
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Totais do filtro
          </p>
          <p class="mt-1 text-lg font-extrabold text-slate-50 tabular-nums">
            {{ currencyFormatter.format(analytics.totalGasto) }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            {{ fmt(analytics.totalLitros, 1) }} L · {{ analytics.totalAbastecimentos }} abast.
          </p>
        </div>
      </section>

      <!-- Grade de 4 Gráficos no Desktop -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- Gráfico 1: Evolução do Consumo (km/L) -->
        <ChartsMobileLineChart
          title="Evolução do Consumo (km/L)"
          unit="km/L"
          accent="cyan"
          :points="analytics.consumptionSeries"
          :average="analytics.mediaKmPorL"
          :decimals="2"
        />

        <!-- Gráfico 2: Visão Mensal Multiuso (R$ | Litros | km) -->
        <ChartsMobileBarChart
          title="Visão Mensal (Gasto, Litros e Rodagem)"
          :items="analytics.monthlySeries"
        />

        <!-- Gráfico 3: Evolução do Preço por Litro (R$/L) -->
        <ChartsMobileLineChart
          title="Preço por Litro (R$/L)"
          unit="/ L"
          prefix="R$ "
          accent="emerald"
          :points="analytics.priceSeries"
          :average="analytics.avgPricePerLiter"
          :decimals="3"
          :badge-text="priceBadgeText"
        />

        <!-- Gráfico 4: Custo por km (R$/km) -->
        <ChartsMobileLineChart
          title="Custo por km Rodado (R$/km)"
          unit="/ km"
          prefix="R$ "
          accent="amber"
          :points="analytics.costPerKmSeries"
          :average="analytics.custoMedioPorKm"
          :decimals="2"
        />
      </div>

      <!-- Bloco C: Recordes & Extremos -->
      <AnalyticsRecordsGrid :records="analytics.records" />

      <!-- Blocos D & E: Comparativo por Combustível + Ranking de Postos -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <AnalyticsFuelComparison :items="analytics.fuelBreakdown" />
        <AnalyticsStationsRanking :stations="analytics.stationRanking" />
      </div>
    </template>
  </div>
</template>

