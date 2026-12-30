<script setup lang="ts">
import {
  AlertTriangle,
  Check,
  CloudRain,
  Lock,
  Moon,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-vue-next'
import {
  computeTripDynamicTimeline,
  getStopBindingMeta,
  isProtectedStopBinding,
  resolveStopBinding,
  resolveStopStatus,
} from '~/utils/tripDynamics'
import {
  getStopTypeLabel,
  groupStopsByDay,
  type TripRecord,
  type TripStopRecord,
} from '~/utils/tripHelpers'

const isOpen = defineModel<boolean>({ required: true })

const props = defineProps<{
  trip: TripRecord
  stops: readonly TripStopRecord[]
  activeDayNumber: number
  nowMs: number
}>()

const emit = defineEmits<{
  notify: [message: string]
  error: [message: string]
}>()

const { applyContingencySkipPlan } = useTrips()

const selectedDay = ref(1)
const extraDelayMin = ref(0)
const draftRainMode = ref(false)
const keptStopIds = ref<string[]>([])
const applying = ref(false)

const DELAY_PRESETS = [
  { label: 'Sem atraso', value: 0 },
  { label: '+30 min', value: 30 },
  { label: '+1h', value: 60 },
  { label: '+2h', value: 120 },
  { label: '+4h', value: 240 },
] as const

const groupedDays = computed(() => groupStopsByDay(props.stops))

const activeDayStops = computed(() => {
  return groupedDays.value.find((g) => g.dayNumber === selectedDay.value)?.stops ?? []
})

const editableDayStops = computed(() => {
  return activeDayStops.value.filter((s) => {
    const st = resolveStopStatus(s)
    return st !== 'concluida' && st !== 'substituida'
  })
})

watch(
  () => isOpen.value,
  (open) => {
    if (!open) return
    const exists = groupedDays.value.some((g) => g.dayNumber === props.activeDayNumber)
    selectedDay.value = exists
      ? props.activeDayNumber
      : (groupedDays.value[0]?.dayNumber ?? 1)
    extraDelayMin.value = 0
    draftRainMode.value = Boolean(props.trip.modo_chuva)
    syncKeptStopsForSelectedDay()
  },
)

watch(selectedDay, () => {
  if (isOpen.value) {
    syncKeptStopsForSelectedDay()
  }
})

function syncKeptStopsForSelectedDay() {
  keptStopIds.value = editableDayStops.value
    .filter((s) => resolveStopStatus(s) !== 'pulada')
    .map((s) => s.id)
}

function isStopKept(stopId: string): boolean {
  return keptStopIds.value.includes(stopId)
}

function toggleKeepStop(stopId: string) {
  if (keptStopIds.value.includes(stopId)) {
    keptStopIds.value = keptStopIds.value.filter((id) => id !== stopId)
  } else {
    keptStopIds.value = [...keptStopIds.value, stopId]
  }
}

function suggestSkipOptionals() {
  keptStopIds.value = editableDayStops.value
    .filter((s) => resolveStopBinding(s) !== 'opcional')
    .map((s) => s.id)
}

function keepAllStops() {
  keptStopIds.value = editableDayStops.value.map((s) => s.id)
}

const simulatedSkippedIds = computed(() => {
  const keptSet = new Set(keptStopIds.value)
  return editableDayStops.value
    .filter((s) => !keptSet.has(s.id))
    .map((s) => s.id)
})

const baselineTimeline = computed(() => {
  return computeTripDynamicTimeline({
    trip: props.trip,
    stops: props.stops,
    nowMs: props.nowMs,
    rainModeOverride: draftRainMode.value,
    extraDelayMin: extraDelayMin.value,
    skippedStopIdsOverride: [],
  })
})

const simulatedTimeline = computed(() => {
  return computeTripDynamicTimeline({
    trip: props.trip,
    stops: props.stops,
    nowMs: props.nowMs,
    rainModeOverride: draftRainMode.value,
    extraDelayMin: extraDelayMin.value,
    skippedStopIdsOverride: simulatedSkippedIds.value,
  })
})

const baselineDaySummary = computed(() => baselineTimeline.value.byDayNumber[selectedDay.value] ?? null)
const simulatedDaySummary = computed(() => simulatedTimeline.value.byDayNumber[selectedDay.value] ?? null)

const minutesSaved = computed(() => {
  const stopsInDay = activeDayStops.value
  const last = stopsInDay[stopsInDay.length - 1]
  if (!last) return 0
  const baseLast = baselineTimeline.value.byStopId[last.id]
  const simLast = simulatedTimeline.value.byStopId[last.id]
  if (!baseLast?.estimatedArrivalMs || !simLast?.estimatedArrivalMs) return 0
  return Math.max(0, Math.round((baseLast.estimatedArrivalMs - simLast.estimatedArrivalMs) / 60_000))
})

const droppedProtectedStops = computed(() => {
  const keptSet = new Set(keptStopIds.value)
  return editableDayStops.value.filter(
    (s) => !keptSet.has(s.id) && isProtectedStopBinding(resolveStopBinding(s)),
  )
})

async function handleApply() {
  if (applying.value) return
  applying.value = true
  try {
    const keptSet = new Set(keptStopIds.value)
    const skipIds: string[] = []
    const restoreIds: string[] = []

    for (const s of editableDayStops.value) {
      const currentStatus = resolveStopStatus(s)
      const shouldKeep = keptSet.has(s.id)
      if (!shouldKeep && currentStatus === 'pendente') {
        skipIds.push(s.id)
      } else if (shouldKeep && currentStatus === 'pulada') {
        restoreIds.push(s.id)
      }
    }

    const res = await applyContingencySkipPlan(props.trip, {
      skipIds,
      restoreIds,
      rainMode: draftRainMode.value,
    })

    if (res.queuedOffline) {
      emit('notify', 'Ajuste aplicado offline — será sincronizado quando houver sinal!')
    } else {
      emit(
        'notify',
        skipIds.length > 0
          ? `Roteiro recalculado (${skipIds.length} parada(s) pulada(s)).`
          : 'Configurações do dia atualizadas!',
      )
    }
    isOpen.value = false
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Erro ao aplicar ajuste no roadbook.')
  } finally {
    applying.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Imprevisto e Replanejamento Offline"
    >
      <div class="w-full max-w-xl mx-auto space-y-4 pb-6">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
              <ShieldAlert class="w-3.5 h-3.5" />
              Replanejador Offline (0 ms)
            </span>
            <h2 class="text-lg font-extrabold text-slate-50">
              Imprevisto / Replanejar Dia {{ selectedDay }}
            </h2>
            <p class="text-xs text-slate-400">
              Escolha o atraso e quais pontos você ainda quer manter antes de recalcular.
            </p>
          </div>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center shrink-0"
            @click="isOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Seletor de dia -->
        <div v-if="groupedDays.length > 1" class="flex flex-wrap gap-1.5">
          <button
            v-for="g in groupedDays"
            :key="g.dayNumber"
            type="button"
            class="px-3 py-1.5 rounded-lg border text-xs font-bold transition"
            :class="
              selectedDay === g.dayNumber
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-slate-900 border-slate-800 text-slate-300'
            "
            @click="selectedDay = g.dayNumber"
          >
            Dia {{ g.dayNumber }}
          </button>
        </div>

        <!-- Atraso simulado + Modo Chuva -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
          <div class="space-y-1.5">
            <span class="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Simular atraso extra
            </span>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in DELAY_PRESETS"
                :key="preset.value"
                type="button"
                class="min-h-9 px-3 rounded-lg border text-xs font-bold transition"
                :class="
                  extraDelayMin === preset.value
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-slate-800 text-slate-300'
                "
                @click="extraDelayMin = preset.value"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>

          <button
            type="button"
            class="w-full min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition"
            :class="
              draftRainMode
                ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            "
            @click="draftRainMode = !draftRainMode"
          >
            <span class="inline-flex items-center gap-2">
              <CloudRain class="w-4 h-4" />
              Modo Chuva (-20% na velocidade média)
            </span>
            <span class="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase" :class="draftRainMode ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-400'">
              {{ draftRainMode ? 'Ativo' : 'Desligado' }}
            </span>
          </button>
        </section>

        <!-- Prévia de impacto no fim do dia -->
        <section
          v-if="baselineDaySummary && simulatedDaySummary"
          class="rounded-2xl bg-slate-900 border border-cyan-500/35 p-3.5 space-y-2 tabular-nums"
        >
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="text-slate-400 font-semibold">Previsão final do Dia {{ selectedDay }}:</span>
            <span class="font-extrabold text-cyan-300">
              {{ simulatedDaySummary.endEstimatedLocalTime || '—' }} {{ simulatedDaySummary.endTimezoneShortLabel }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              v-if="minutesSaved > 0"
              class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold"
            >
              Recupera ~{{ minutesSaved }} min
            </span>
            <span
              v-if="simulatedDaySummary.hasAfterSunsetAlert"
              class="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold inline-flex items-center gap-1"
            >
              <Moon class="w-3 h-3" />
              Trecho após o pôr do sol
            </span>
            <span
              v-if="simulatedDaySummary.hasClosingAlert || simulatedDaySummary.hasDeadlineAlert"
              class="px-2 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-red-200 font-bold inline-flex items-center gap-1"
            >
              <AlertTriangle class="w-3 h-3" />
              Risco de horário-limite / fechamento
            </span>
          </div>
        </section>

        <!-- Lista de pontos para manter ou pular -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="space-y-0.5">
              <span class="block text-xs font-extrabold text-slate-100">
                Quais pontos você ainda quer manter?
              </span>
              <span class="block text-[11px] text-slate-400 leading-snug">
                Pontos protegidos vêm marcados por padrão, mas você pode desmarcar qualquer um se estiver fechado, cansado ou com imprevisto.
              </span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] font-bold text-amber-200 inline-flex items-center gap-1"
                @click="suggestSkipOptionals"
              >
                <Sparkles class="w-3 h-3" />
                Cortar opcionais
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-bold text-slate-300 inline-flex items-center gap-1"
                @click="keepAllStops"
              >
                <RotateCcw class="w-3 h-3" />
                Manter todos
              </button>
            </div>
          </div>

          <div
            v-if="editableDayStops.length === 0"
            class="text-xs text-slate-400 py-3 text-center"
          >
            Todas as paradas deste dia já foram concluídas.
          </div>

          <ul v-else class="space-y-2">
            <li v-for="stop in editableDayStops" :key="stop.id">
              <button
                type="button"
                class="w-full text-left rounded-xl border p-3 flex items-start gap-3 transition"
                :class="
                  isStopKept(stop.id)
                    ? 'bg-slate-950 border-slate-700'
                    : 'bg-slate-950/40 border-slate-800/70 opacity-75'
                "
                @click="toggleKeepStop(stop.id)"
              >
                <span
                  class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5"
                  :class="
                    isStopKept(stop.id)
                      ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                      : 'bg-slate-900 border-slate-600 text-transparent'
                  "
                >
                  <Check class="w-3.5 h-3.5" />
                </span>

                <div class="flex-1 min-w-0 space-y-0.5">
                  <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      class="text-xs sm:text-sm font-bold"
                      :class="isStopKept(stop.id) ? 'text-slate-100' : 'line-through text-slate-400'"
                    >
                      {{ stop.titulo }}
                    </span>
                    <span
                      v-if="simulatedTimeline.byStopId[stop.id]?.estimatedLocalTime && isStopKept(stop.id)"
                      class="text-[11px] font-extrabold text-cyan-300 tabular-nums"
                    >
                      {{ simulatedTimeline.byStopId[stop.id]?.estimatedLocalTime }}
                    </span>
                    <span
                      v-else-if="!isStopKept(stop.id)"
                      class="text-[10px] font-extrabold uppercase text-amber-300"
                    >
                      Será pulada
                    </span>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      class="px-1.5 py-0.5 rounded border font-bold inline-flex items-center gap-1"
                      :class="
                        isProtectedStopBinding(resolveStopBinding(stop))
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : resolveStopBinding(stop) === 'autonomia'
                            ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                      "
                    >
                      <Lock v-if="isProtectedStopBinding(resolveStopBinding(stop))" class="w-2.5 h-2.5" />
                      {{ getStopBindingMeta(resolveStopBinding(stop)).shortLabel }}
                    </span>
                    <span class="text-slate-400">
                      {{ getStopTypeLabel(stop.tipo) }}
                      <template v-if="simulatedTimeline.byStopId[stop.id]?.stayMinutes">
                        · +{{ simulatedTimeline.byStopId[stop.id]?.stayMinutes }} min parado
                      </template>
                    </span>
                    <span
                      v-if="isStopKept(stop.id) && simulatedTimeline.byStopId[stop.id]?.missesHardDeadline"
                      class="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/50 text-red-200 font-bold"
                    >
                      Estoura limite {{ simulatedTimeline.byStopId[stop.id]?.deadlineTimeLocal }}
                    </span>
                    <span
                      v-else-if="isStopKept(stop.id) && simulatedTimeline.byStopId[stop.id]?.missesClosingWindow"
                      class="px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/50 text-red-200 font-bold"
                    >
                      Chega fechado (fecha {{ simulatedTimeline.byStopId[stop.id]?.closingTimeLocal }})
                    </span>
                    <span
                      v-if="isStopKept(stop.id) && simulatedTimeline.byStopId[stop.id]?.arrivesAfterSunset"
                      class="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200 font-bold"
                    >
                      Após o sol ({{ simulatedTimeline.byStopId[stop.id]?.sunsetLocalTime }})
                    </span>
                  </div>
                </div>
              </button>
            </li>
          </ul>

          <div
            v-if="droppedProtectedStops.length > 0"
            class="rounded-xl bg-amber-500/15 border border-amber-400/50 p-3 text-xs text-amber-200 flex items-start gap-2"
          >
            <AlertTriangle class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              Atenção: você desmarcou {{ droppedProtectedStops.length }} ponto(s) protegido(s)
              (<strong>{{ droppedProtectedStops.map((s) => s.titulo).join(', ') }}</strong>).
              Ao aplicar, eles ficarão marcados como <strong>Pulada</strong> (você pode restaurar quando quiser).
            </span>
          </div>
        </section>

        <div class="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            class="min-h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold"
            @click="isOpen = false"
          >
            Cancelar
          </button>
          <button
            type="button"
            :disabled="applying"
            class="min-h-12 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold"
            @click="handleApply"
          >
            {{ applying ? 'Aplicando...' : 'Aplicar ajuste no roadbook' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

