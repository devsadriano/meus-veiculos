<script setup lang="ts">
import type { DeepReadonly } from 'vue'
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Compass,
  ExternalLink,
  Link2,
  LoaderCircle,
  MapPin,
  Navigation,
  ShieldAlert,
  Sun,
  WifiOff,
  Wind,
  X,
} from 'lucide-vue-next'
import {
  formatTripIsoDateBr,
  type TripRecord,
  type TripStopRecord,
} from '~/utils/tripHelpers'
import { parseGoogleMapsDirectionsUrl } from '~/utils/tripOfflineGps'
import type {
  RouteSegmentStatus,
  TripRouteConditionsReport,
  WeatherSeverity,
} from '~/utils/tripRouteConditions'

const props = defineProps<{
  modelValue: boolean
  trip: TripRecord
  stops: readonly TripStopRecord[]
  isOnline: boolean
  reportsByScope: Readonly<Record<string, DeepReadonly<TripRouteConditionsReport>>>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  notify: [message: string]
}>()

const { applyGoogleMapsUrlToStops, saveTripRouteReport } = useTrips()

const selectedDay = ref<number | null>(null)
const mapsUrlInput = ref('')
const checking = ref(false)
const savingCoords = ref(false)
const modalError = ref<string | null>(null)
const modalSuccess = ref<string | null>(null)

const availableDays = computed<number[]>(() => {
  const days = new Set<number>()
  for (const stop of props.stops) {
    if (stop.dia_numero >= 1) {
      days.add(stop.dia_numero)
    }
  }
  return Array.from(days).sort((a, b) => a - b)
})

const scopeKey = computed(() => (selectedDay.value ? `day:${selectedDay.value}` : 'all'))

const currentReport = computed<DeepReadonly<TripRouteConditionsReport> | null>(() => {
  return props.reportsByScope[scopeKey.value] ?? null
})

const parsedInputWaypoints = computed(() => {
  const raw = mapsUrlInput.value.trim()
  if (!raw) {
    return []
  }
  return parseGoogleMapsDirectionsUrl(raw)
})

const parsedCoordsCount = computed(() => {
  return parsedInputWaypoints.value.filter(wp => wp.latitude != null && wp.longitude != null).length
})

const scopedStops = computed(() => {
  if (!selectedDay.value) {
    return props.stops
  }
  return props.stops.filter(s => s.dia_numero === selectedDay.value)
})

const checkedAtLabel = computed(() => {
  const raw = currentReport.value?.checked_at
  if (!raw) {
    return null
  }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
})

function close() {
  emit('update:modelValue', false)
}

function getStatusBannerClass(status: RouteSegmentStatus): string {
  switch (status) {
    case 'interditado':
      return 'bg-red-500/15 border-red-500/50 text-red-200'
    case 'atencao':
      return 'bg-amber-500/15 border-amber-500/50 text-amber-200'
    default:
      return 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
  }
}

function getStatusLabel(status: RouteSegmentStatus): string {
  switch (status) {
    case 'interditado':
      return 'Interditado / Bloqueio'
    case 'atencao':
      return 'Atenção / Alerta'
    default:
      return 'Situação Normal'
  }
}

function getWeatherBadge(severity: WeatherSeverity): { label: string; cls: string } {
  switch (severity) {
    case 'chuva_forte':
      return {
        label: 'Chuva forte / vento',
        cls: 'bg-red-500/20 border-red-400/50 text-red-200',
      }
    case 'chuva_moderada':
      return {
        label: 'Chuva moderada',
        cls: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
      }
    default:
      return {
        label: 'Tempo firme',
        cls: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
      }
  }
}

function buildLiveMapsUrl(): string {
  if (mapsUrlInput.value.trim().startsWith('http')) {
    return mapsUrlInput.value.trim()
  }
  const origem = encodeURIComponent(props.trip.origem || scopedStops.value[0]?.titulo || '')
  const destino = encodeURIComponent(
    props.trip.destino || scopedStops.value[scopedStops.value.length - 1]?.titulo || '',
  )
  return `https://www.google.com/maps/dir/?api=1&origin=${origem}&destination=${destino}&travelmode=driving`
}

async function handleSaveCoordsFromUrl() {
  modalError.value = null
  modalSuccess.value = null
  if (!mapsUrlInput.value.trim() || parsedCoordsCount.value === 0) {
    modalError.value = 'Cole um link do Google Maps com coordenadas (!1d...!2d...) válidas.'
    return
  }

  savingCoords.value = true
  try {
    const res = await applyGoogleMapsUrlToStops(
      props.trip.id,
      mapsUrlInput.value.trim(),
      selectedDay.value,
    )
    if (res.updatedCount > 0) {
      const msg = `${res.updatedCount} parada(s) atualizada(s) com coordenadas GPS offline!`
      modalSuccess.value = msg
      emit('notify', msg)
    } else {
      modalError.value =
        'Não foi possível associar automaticamente as coordenadas às paradas deste escopo. Verifique o dia selecionado.'
    }
  } catch (err) {
    modalError.value = err instanceof Error ? err.message : 'Erro ao salvar coordenadas.'
  } finally {
    savingCoords.value = false
  }
}

async function handleCheckRouteNow() {
  modalError.value = null
  modalSuccess.value = null

  if (!props.isOnline) {
    modalError.value = 'Você está sem internet. Exibindo o último boletim salvo localmente.'
    return
  }

  checking.value = true
  try {
    const response = await $fetch<{
      report: TripRouteConditionsReport
    }>('/api/verificar-rota-viagem', {
      method: 'POST',
      body: {
        tripId: props.trip.id,
        tripTitle: props.trip.titulo,
        origem: props.trip.origem,
        destino: props.trip.destino,
        dayNumber: selectedDay.value,
        mapsUrl: mapsUrlInput.value.trim() || null,
        stops: scopedStops.value.map(s => ({
          id: s.id,
          titulo: s.titulo,
          local_busca: s.local_busca,
          dia_numero: s.dia_numero,
          data_prevista: s.data_prevista,
          latitude: s.latitude,
          longitude: s.longitude,
        })),
      },
    })

    await saveTripRouteReport(
      props.trip.id,
      props.trip.veiculo_id,
      scopeKey.value,
      response.report,
    )
    modalSuccess.value = 'Boletim atualizado e salvo para consulta em Modo Avião!'
    emit('notify', 'Boletim de interdições e clima salvo offline.')
  } catch (err: unknown) {
    const fetchErr = err as { data?: { message?: string }; message?: string }
    modalError.value =
      fetchErr?.data?.message ||
      fetchErr?.message ||
      'Não foi possível verificar as condições da rota agora.'
  } finally {
    checking.value = false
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
      aria-label="Interdições e Chuva na Rota"
    >
      <div class="w-full max-w-lg lg:max-w-3xl rounded-3xl bg-slate-900 border border-slate-800 p-4 sm:p-6 space-y-4 shadow-2xl my-auto">
        <!-- Cabeçalho -->
        <div class="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div class="space-y-0.5 min-w-0">
            <h2 class="text-lg font-extrabold text-slate-50 flex items-center gap-2">
              <ShieldAlert class="w-5 h-5 text-amber-400 shrink-0" />
              Interdições & Chuva na Rota
            </h2>
            <p class="text-xs text-slate-400 truncate">
              {{ trip.titulo }}
            </p>
          </div>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
            aria-label="Fechar modal"
            @click="close"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Seletor de escopo -->
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="min-h-9 px-3 rounded-xl border text-xs font-bold transition"
            :class="
              selectedDay === null
                ? 'bg-cyan-400 border-cyan-300 text-slate-950 font-extrabold'
                : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-cyan-400/60'
            "
            @click="selectedDay = null"
          >
            Rota Completa
          </button>
          <button
            v-for="day in availableDays"
            :key="day"
            type="button"
            class="min-h-9 px-3 rounded-xl border text-xs font-bold transition"
            :class="
              selectedDay === day
                ? 'bg-cyan-400 border-cyan-300 text-slate-950 font-extrabold'
                : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-cyan-400/60'
            "
            @click="selectedDay = day"
          >
            Dia {{ day }}
          </button>
        </div>

        <!-- Campo opcional para colar link do Google Maps -->
        <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5">
          <label for="route-maps-url" class="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Link2 class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            Colar link do Google Maps (opcional)
          </label>
          <textarea
            id="route-maps-url"
            v-model="mapsUrlInput"
            rows="2"
            placeholder="https://www.google.com/maps/dir/..."
            class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 resize-none"
          />
          <div v-if="parsedInputWaypoints.length > 0" class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] text-emerald-300 font-semibold">
              {{ parsedInputWaypoints.length }} ponto(s) detectado(s) · {{ parsedCoordsCount }} com GPS exato
            </span>
            <button
              v-if="parsedCoordsCount > 0"
              type="button"
              :disabled="savingCoords"
              class="min-h-9 px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/50 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              @click="handleSaveCoordsFromUrl"
            >
              <LoaderCircle v-if="savingCoords" class="w-3.5 h-3.5 animate-spin" />
              <MapPin v-else class="w-3.5 h-3.5" />
              Salvar coordenadas GPS desse link nas paradas
            </button>
          </div>
        </div>

        <!-- Botão principal + status offline -->
        <div class="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            :disabled="checking || !isOnline"
            class="flex-1 min-h-12 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="handleCheckRouteNow"
          >
            <LoaderCircle v-if="checking" class="w-4 h-4 animate-spin" />
            <ShieldAlert v-else class="w-4 h-4" />
            {{ checking ? 'Pesquisando boletins e clima...' : 'Verificar Interdições & Clima Agora' }}
          </button>

          <a
            :href="buildLiveMapsUrl()"
            target="_blank"
            rel="noopener noreferrer"
            class="min-h-12 px-4 rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 font-bold text-xs flex items-center justify-center gap-1.5 transition"
          >
            <Navigation class="w-4 h-4 shrink-0" />
            Abrir no Maps
            <ExternalLink class="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>

        <div
          v-if="!isOnline"
          class="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-200 flex items-center gap-2"
        >
          <WifiOff class="w-4 h-4 shrink-0 text-amber-300" />
          <span>Sem internet no momento — exibindo o último boletim salvo localmente.</span>
        </div>

        <div
          v-if="modalError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2 text-xs text-red-200 flex items-center gap-2"
          role="alert"
        >
          <AlertTriangle class="w-4 h-4 shrink-0 text-red-300" />
          <span>{{ modalError }}</span>
        </div>

        <div
          v-if="modalSuccess"
          class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-300" />
          <span>{{ modalSuccess }}</span>
        </div>

        <!-- Resultado / Último boletim salvo -->
        <div v-if="currentReport" class="space-y-4">
          <div
            class="rounded-2xl border p-3.5 space-y-1.5"
            :class="getStatusBannerClass(currentReport.overall_status)"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-extrabold uppercase tracking-wider">
                {{ getStatusLabel(currentReport.overall_status) }}
              </span>
              <span v-if="checkedAtLabel" class="text-[11px] opacity-85 tabular-nums">
                Atualizado em {{ checkedAtLabel }}
              </span>
            </div>
            <p class="text-xs leading-relaxed">
              {{ currentReport.resumo }}
            </p>
          </div>

          <!-- Trechos analisados -->
          <div v-if="currentReport.trechos.length > 0" class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
              Trechos analisados ({{ currentReport.trechos.length }})
            </h3>
            <ul class="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-2.5">
              <li
                v-for="(seg, idx) in currentReport.trechos"
                :key="idx"
                class="rounded-2xl bg-slate-950 border p-3 space-y-1.5"
                :class="
                  seg.status === 'interditado'
                    ? 'border-red-500/50'
                    : seg.status === 'atencao'
                      ? 'border-amber-500/45'
                      : 'border-slate-800'
                "
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="text-xs font-extrabold text-slate-100">
                      {{ seg.trecho }}
                    </p>
                    <p v-if="seg.rodovia" class="text-[11px] font-bold text-cyan-300">
                      {{ seg.rodovia }}
                    </p>
                  </div>
                  <span
                    class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase shrink-0"
                    :class="getStatusBannerClass(seg.status)"
                  >
                    {{ seg.status === 'interditado' ? 'Interditado' : seg.status === 'atencao' ? 'Atenção' : 'Normal' }}
                  </span>
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  {{ seg.motivo }}
                </p>
                <p v-if="seg.desvio_sugerido" class="text-[11px] text-amber-200">
                  <strong>Desvio sugerido:</strong> {{ seg.desvio_sugerido }}
                </p>
                <p v-if="seg.atualizado_em" class="text-[10px] text-slate-500">
                  Fonte/data: {{ seg.atualizado_em }}
                </p>
              </li>
            </ul>
          </div>

          <!-- Previsão de chuva e vento por parada -->
          <div v-if="currentReport.clima_paradas.length > 0" class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <CloudRain class="w-3.5 h-3.5 text-cyan-400" />
              Previsão de Chuva & Vento (Open-Meteo)
            </h3>
            <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              <li
                v-for="(w, idx) in currentReport.clima_paradas"
                :key="idx"
                class="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1.5"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-slate-100 truncate">
                      {{ w.label }}
                    </p>
                    <p v-if="w.data" class="text-[10px] text-slate-500 tabular-nums">
                      {{ formatTripIsoDateBr(w.data, { omitYear: true }) }}
                    </p>
                  </div>
                  <Sun
                    v-if="w.severity === 'tempo_firme'"
                    class="w-4 h-4 text-emerald-300 shrink-0"
                  />
                  <CloudRain
                    v-else
                    class="w-4 h-4 shrink-0"
                    :class="w.severity === 'chuva_forte' ? 'text-red-300' : 'text-amber-300'"
                  />
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300 tabular-nums">
                  <span v-if="w.precip_mm !== null">{{ w.precip_mm.toFixed(1).replace('.', ',') }} mm</span>
                  <span v-if="w.precip_prob_max !== null">· {{ w.precip_prob_max }}%</span>
                  <span v-if="w.wind_max_kmh !== null" class="inline-flex items-center gap-0.5">
                    · <Wind class="w-3 h-3 text-slate-400" /> {{ w.wind_max_kmh }} km/h
                  </span>
                </div>
                <span
                  class="inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold"
                  :class="getWeatherBadge(w.severity).cls"
                >
                  {{ getWeatherBadge(w.severity).label }}
                </span>
              </li>
            </ul>
          </div>

          <!-- Fontes consultadas -->
          <div v-if="currentReport.sources.length > 0" class="space-y-1.5">
            <h3 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Fontes consultadas
            </h3>
            <div class="flex flex-wrap gap-1.5">
              <a
                v-for="(src, idx) in currentReport.sources"
                :key="idx"
                :href="src.url"
                target="_blank"
                rel="noopener noreferrer"
                class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-400/60 text-[11px] text-cyan-300 inline-flex items-center gap-1 max-w-full"
              >
                <span class="truncate max-w-52">{{ src.title }}</span>
                <ExternalLink class="w-3 h-3 shrink-0" />
              </a>
            </div>
          </div>

          <p class="text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5">
            <Compass class="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
            <span>{{ currentReport.disclaimer }}</span>
          </p>
        </div>

        <div
          v-else
          class="rounded-2xl bg-slate-950 border border-dashed border-slate-800 p-6 text-center space-y-2"
        >
          <ShieldAlert class="w-7 h-7 text-slate-500 mx-auto" />
          <p class="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Ainda não há boletim salvo para <strong>{{ selectedDay ? `Dia ${selectedDay}` : 'a rota completa' }}</strong>.
            Clique em <strong>Verificar Interdições & Clima Agora</strong> (com internet) para pesquisar rodovias e salvar uma cópia offline antes de pegar a estrada.
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

