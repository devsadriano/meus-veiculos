<script setup lang="ts">
import {
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Copy,
  ExternalLink,
  Flag,
  Fuel,
  Lock,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  Plus,
  Route as RouteIcon,
  SkipForward,
  X,
} from 'lucide-vue-next'
import {
  buildFamilyStatusWhatsAppMessage,
  buildFamilyStatusWhatsAppUrl,
  getStopBindingMeta,
  isProtectedStopBinding,
  resolveStopBinding,
  type RidingModeSnapshot,
} from '~/utils/tripDynamics'
import {
  formatTripIsoDateBr,
  type TripRecord,
  type TripStopRecord,
} from '~/utils/tripHelpers'
import type { OfflineStopGpsLinks } from '~/utils/tripOfflineGps'

const props = defineProps<{
  trip: TripRecord
  vehicleLabel?: string | null
  snapshot: RidingModeSnapshot
  nextStopGpsLinks: OfflineStopGpsLinks | null
  remainingDayRouteUrl: string | null
  remainingDayIsPartial?: boolean
  isOnline: boolean
  isPlannedPreview?: boolean
}>()

const emit = defineEmits<{
  checkin: [stop: TripStopRecord]
  refuel: [stop: TripStopRecord]
  openFuelGeneric: []
  openContingency: []
  toggleRain: []
  copyGps: [stop: TripStopRecord]
  copyLink: [stop: TripStopRecord]
  copyFamilyStatus: [text: string]
  skipStop: [stop: TripStopRecord]
  skipMissedStops: [stops: TripStopRecord[]]
  finishTrip: []
  addStop: []
  openStory: []
  closePreview: []
}>()

const showNavSheet = ref(false)
const copiedFamily = ref(false)
let copiedFamilyTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => props.snapshot.nextStop?.id,
  () => {
    showNavSheet.value = false
  },
)

onBeforeUnmount(() => {
  if (copiedFamilyTimer) {
    clearTimeout(copiedFamilyTimer)
    copiedFamilyTimer = null
  }
})

function isExternalHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

const familyParams = computed(() => ({
  tripTitle: props.trip.titulo,
  vehicleLabel: props.vehicleLabel,
  lastCompletedStop: props.snapshot.lastCompletedStop,
  nextStop: props.snapshot.nextStop,
  nextStopEta: props.snapshot.nextStopEta,
  nextStopRemainingKm: props.snapshot.nextStopRemainingKm,
  dayEndStop: props.snapshot.dayEndStop,
  dayEndEta: props.snapshot.dayEndEta,
  rainMode: Boolean(props.trip.modo_chuva),
}))

const whatsappUrl = computed(() => buildFamilyStatusWhatsAppUrl(familyParams.value))

const nextStopBinding = computed(() => {
  if (!props.snapshot.nextStop) {
    return null
  }
  return resolveStopBinding(props.snapshot.nextStop)
})

const isNextStopProtected = computed(() => {
  return nextStopBinding.value ? isProtectedStopBinding(nextStopBinding.value) : true
})

const isFuelLowForNextLeg = computed(() => {
  if (props.snapshot.hasFuelAlertAhead) {
    return true
  }
  const fuel = props.snapshot.fuelKmRemaining
  const leg = props.snapshot.nextStopRemainingKm
  return fuel !== null && leg !== null && fuel < leg + 25
})

const dayLabelFormatted = computed(() => {
  const dateBr = props.snapshot.dayDateIso
    ? formatTripIsoDateBr(props.snapshot.dayDateIso, { omitYear: true })
    : null
  return dateBr
    ? `DIA ${props.snapshot.activeDayNumber} · ${dateBr}`
    : `DIA ${props.snapshot.activeDayNumber}`
})

const showDayEndLine = computed(() => {
  return Boolean(
    props.snapshot.dayEndStop &&
      props.snapshot.dayEndStop.id !== props.snapshot.nextStop?.id &&
      props.snapshot.dayEndEta?.estimatedLocalTime,
  )
})

function handleCopyFamily() {
  const text = buildFamilyStatusWhatsAppMessage(familyParams.value)
  emit('copyFamilyStatus', text)
  copiedFamily.value = true
  if (copiedFamilyTimer) {
    clearTimeout(copiedFamilyTimer)
  }
  copiedFamilyTimer = setTimeout(() => {
    copiedFamily.value = false
    copiedFamilyTimer = null
  }, 2200)
}
</script>

<template>
  <section
    class="rounded-2xl bg-linear-to-br from-slate-900 via-slate-900 to-cyan-950/50 border-2 border-cyan-400/60 p-4 space-y-3.5 shadow-lg shadow-cyan-950/40"
    aria-label="Modo Pilotagem"
  >
    <!-- Cabeçalho compacto -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-400 text-slate-950 text-[11px] font-black uppercase tracking-wider tabular-nums">
          <Navigation class="w-3.5 h-3.5" />
          Modo Pilotagem · {{ dayLabelFormatted }}
        </span>
        <span class="px-2 py-1 rounded-lg bg-slate-950/80 border border-slate-700 text-[11px] font-extrabold text-slate-200 tabular-nums">
          {{ snapshot.completedCountInDay }}/{{ snapshot.totalActiveCountInDay }}
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="min-h-9 px-2.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 transition"
          :class="
            trip.modo_chuva
              ? 'bg-sky-500/25 border-sky-400/80 text-sky-100'
              : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-sky-400/50'
          "
          @click="emit('toggleRain')"
        >
          <CloudRain class="w-3.5 h-3.5 shrink-0" />
          {{ trip.modo_chuva ? 'Chuva (-20%)' : 'Chuva' }}
        </button>

        <button
          v-if="isPlannedPreview"
          type="button"
          class="min-h-9 px-2.5 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-300 hover:text-slate-100 text-[11px] font-bold inline-flex items-center gap-1"
          @click="emit('closePreview')"
        >
          <X class="w-3.5 h-3.5" />
          Fechar prévia
        </button>
      </div>
    </div>

    <!-- Corpo principal (1 col mobile / 12 col desktop) -->
    <div class="lg:grid lg:grid-cols-12 lg:gap-4 space-y-3.5 lg:space-y-0">
      <!-- Coluna esquerda: próxima parada + telemetria + alertas -->
      <div class="lg:col-span-7 space-y-3 min-w-0">
        <!-- Virada de dia (ex.: chegou no Pernoite do Dia 1 e próxima parada é no Dia 2) -->
        <div
          v-if="snapshot.dayCompletedTransition"
          class="rounded-xl bg-emerald-500/15 border border-emerald-400/50 px-3 py-2 text-xs text-emerald-100 flex items-start gap-2"
        >
          <Moon class="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          <span class="leading-snug">
            <strong>Dia {{ snapshot.dayCompletedTransition.completedDayNumber }} concluído</strong>
            ({{ snapshot.dayCompletedTransition.completedStopTitle }}) · Próxima saída:
            <strong>
              Dia {{ snapshot.dayCompletedTransition.nextDayNumber }}
              <template v-if="snapshot.dayCompletedTransition.nextDayDateIso">
                ({{ formatTripIsoDateBr(snapshot.dayCompletedTransition.nextDayDateIso, { omitYear: true }) }}<template v-if="snapshot.dayCompletedTransition.nextDayStartTime"> às {{ snapshot.dayCompletedTransition.nextDayStartTime }}</template>)
              </template>
              <template v-else-if="snapshot.dayCompletedTransition.nextDayStartTime">
                (às {{ snapshot.dayCompletedTransition.nextDayStartTime }})
              </template>
            </strong>
          </span>
        </div>

        <!-- Aviso discreto de parada(s) anterior(es) sem check-in -->
        <div
          v-if="snapshot.missedEarlierStops.length > 0"
          class="rounded-xl bg-amber-500/10 border border-amber-400/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200"
        >
          <span class="inline-flex items-center gap-1.5">
            <AlertTriangle class="w-3.5 h-3.5 text-amber-300 shrink-0" />
            {{ snapshot.missedEarlierStops.length }} parada(s) anterior(es) sem check-in
          </span>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-400/50 hover:bg-amber-400/30 text-amber-100 font-extrabold text-[10px]"
            @click="emit('skipMissedStops', snapshot.missedEarlierStops)"
          >
            Marcar como pulada(s)
          </button>
        </div>

        <template v-if="snapshot.nextStop">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider">
              <span class="text-cyan-300">Próxima parada</span>

              <span
                v-if="nextStopBinding"
                class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border"
                :class="
                  isNextStopProtected
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                    : nextStopBinding === 'autonomia'
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                      : 'bg-slate-950 border-slate-700 text-slate-300'
                "
              >
                <Lock v-if="isNextStopProtected" class="w-2.5 h-2.5" />
                {{ getStopBindingMeta(nextStopBinding).shortLabel }}
              </span>

              <span
                v-if="snapshot.fuelUrgencyForNextStop"
                class="px-1.5 py-0.5 rounded border"
                :class="
                  snapshot.fuelUrgencyForNextStop === 'critico'
                    ? 'bg-red-500/25 border-red-400/65 text-red-100'
                    : snapshot.fuelUrgencyForNextStop === 'recomendado'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                      : 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                "
              >
                {{
                  snapshot.fuelUrgencyForNextStop === 'critico'
                    ? 'Abast. crítico'
                    : snapshot.fuelUrgencyForNextStop === 'recomendado'
                      ? 'Recomendado'
                      : 'Folga · Pode pular'
                }}
              </span>
            </div>

            <h2 class="text-lg sm:text-xl font-black text-white leading-tight wrap-break-word">
              {{ snapshot.nextStop.titulo }}
            </h2>

            <p
              v-if="snapshot.nextStop.local_busca"
              class="text-xs text-slate-300 flex items-start gap-1 leading-snug"
            >
              <MapPin class="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
              <span>{{ snapshot.nextStop.local_busca }}</span>
            </p>
          </div>

          <!-- 3 Tiles de telemetria -->
          <div class="grid grid-cols-3 gap-2 tabular-nums">
            <div class="rounded-xl bg-slate-950/90 border border-slate-700/90 p-2.5">
              <span class="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Chegada
              </span>
              <p
                class="mt-0.5 text-base sm:text-lg font-black leading-tight"
                :class="
                  snapshot.nextStopEta?.missesHardDeadline || snapshot.nextStopEta?.missesClosingWindow
                    ? 'text-red-300'
                    : snapshot.nextStopEta?.arrivesAfterSunset
                      ? 'text-amber-200'
                      : 'text-cyan-200'
                "
              >
                {{ snapshot.nextStopEta?.estimatedLocalTime || '—' }}
              </p>
              <span class="block text-[10px] font-bold text-slate-400 truncate">
                {{ snapshot.nextStopEta?.timezoneShortLabel || 'BRT' }}
                <template v-if="snapshot.nextStopEta && snapshot.nextStopEta.timezoneDiffMinutesFromPrev > 0">
                  · +{{ Math.round(snapshot.nextStopEta.timezoneDiffMinutesFromPrev / 60) }}h fuso
                </template>
                <template v-else-if="snapshot.nextStopEta && snapshot.nextStopEta.timezoneDiffMinutesFromPrev < 0">
                  · {{ Math.round(snapshot.nextStopEta.timezoneDiffMinutesFromPrev / 60) }}h fuso
                </template>
                <template v-else-if="snapshot.nextStopEta && (snapshot.nextStopEta.delayMinutes ?? 0) >= 10">
                  · +{{ snapshot.nextStopEta.delayMinutes }}m
                </template>
              </span>
            </div>

            <div class="rounded-xl bg-slate-950/90 border border-slate-700/90 p-2.5">
              <span class="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Faltam
              </span>
              <p class="mt-0.5 text-base sm:text-lg font-black text-slate-50 leading-tight">
                {{
                  snapshot.nextStopRemainingKm !== null
                    ? `~${snapshot.nextStopRemainingKm.toLocaleString('pt-BR')} km`
                    : '—'
                }}
              </p>
              <span class="block text-[10px] font-bold text-slate-400 truncate">
                <template v-if="showDayEndLine">
                  Fim dia {{ snapshot.dayEndEta!.estimatedLocalTime }}
                </template>
                <template v-else-if="snapshot.nextStopEta?.travelMinutes">
                  ~{{ snapshot.nextStopEta.travelMinutes }} min
                </template>
                <template v-else>
                  —
                </template>
              </span>
            </div>

            <div
              class="rounded-xl bg-slate-950/90 border p-2.5"
              :class="isFuelLowForNextLeg ? 'border-red-400/70 bg-red-950/30' : 'border-slate-700/90'"
            >
              <span class="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Tanque
              </span>
              <p
                class="mt-0.5 text-base sm:text-lg font-black leading-tight"
                :class="isFuelLowForNextLeg ? 'text-red-300' : 'text-emerald-300'"
              >
                {{
                  snapshot.fuelKmRemaining !== null
                    ? `~${snapshot.fuelKmRemaining.toLocaleString('pt-BR')} km`
                    : '—'
                }}
              </p>
              <span
                class="block text-[10px] font-bold truncate"
                :class="isFuelLowForNextLeg ? 'text-red-200' : 'text-slate-400'"
              >
                {{ isFuelLowForNextLeg ? 'Atenção!' : 'Autonomia est.' }}
              </span>
            </div>
          </div>

          <!-- Faixa de alertas ativos -->
          <div v-if="snapshot.activeAlerts.length > 0" class="flex flex-wrap gap-1.5">
            <span
              v-for="(alert, idx) in snapshot.activeAlerts"
              :key="idx"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-extrabold"
              :class="
                alert.tone === 'red'
                  ? 'bg-red-500/20 border-red-400/65 text-red-100'
                  : 'bg-amber-500/20 border-amber-400/60 text-amber-100'
              "
            >
              <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
              {{ alert.label }}
            </span>
          </div>
        </template>

        <!-- Todas as paradas concluídas -->
        <div
          v-else
          class="rounded-xl bg-emerald-500/15 border border-emerald-400/50 p-4 flex items-center gap-3"
        >
          <CheckCircle2 class="w-8 h-8 text-emerald-300 shrink-0" />
          <div class="space-y-0.5 min-w-0">
            <h2 class="text-base font-black text-emerald-100">
              Todas as paradas do roadbook concluídas!
            </h2>
            <p class="text-xs text-emerald-200/90">
              Excelente viagem! Você pode avisar a família ou gerar a história e o resumo abaixo.
            </p>
          </div>
        </div>
      </div>

      <!-- Coluna direita: 3 botões grandes para luvas + folha Navegar + atalhos -->
      <div class="lg:col-span-5 flex flex-col justify-between gap-2.5">
        <div v-if="!snapshot.nextStop" class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2">
          <button
            v-if="trip.status === 'em_andamento'"
            type="button"
            class="min-h-14 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition"
            @click="emit('finishTrip')"
          >
            <Flag class="w-5 h-5 shrink-0" />
            <span>Concluir viagem</span>
          </button>

          <button
            type="button"
            class="min-h-14 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition"
            @click="emit('addStop')"
          >
            <Plus class="w-5 h-5 shrink-0" />
            <span>Adicionar outra parada</span>
          </button>

          <button
            type="button"
            class="min-h-14 px-4 rounded-xl bg-slate-950 border-2 border-cyan-400/55 hover:border-cyan-300 text-cyan-200 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            @click="emit('openStory')"
          >
            <BookOpen class="w-5 h-5 shrink-0" />
            <span>Ver História / Resumo</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2">
          <!-- Botão 1: Navegar ▾ -->
          <button
            type="button"
            :disabled="!snapshot.nextStop || !nextStopGpsLinks"
            class="min-h-14 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition disabled:opacity-40"
            :aria-expanded="showNavSheet"
            @click="showNavSheet = !showNavSheet"
          >
            <Navigation class="w-5 h-5 shrink-0" />
            <span>Navegar</span>
            <ChevronUp v-if="showNavSheet" class="w-4 h-4 shrink-0" />
            <ChevronDown v-else class="w-4 h-4 shrink-0" />
          </button>

          <!-- Botão 2: Abastecer aqui ou Fazer Check-in -->
          <button
            v-if="snapshot.nextStop && snapshot.nextStop.tipo === 'abastecimento'"
            type="button"
            class="min-h-14 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition"
            @click="emit('refuel', snapshot.nextStop)"
          >
            <Fuel class="w-5 h-5 shrink-0" />
            <span>Abastecer aqui</span>
          </button>
          <button
            v-else-if="snapshot.nextStop"
            type="button"
            class="min-h-14 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition"
            @click="emit('checkin', snapshot.nextStop)"
          >
            <Camera class="w-5 h-5 shrink-0" />
            <span>Fazer Check-in</span>
          </button>

          <!-- Botão 3: Imprevisto -->
          <button
            type="button"
            class="min-h-14 px-4 rounded-xl bg-slate-950 border-2 border-amber-400/60 hover:border-amber-300 text-amber-200 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            @click="emit('openContingency')"
          >
            <SkipForward class="w-5 h-5 shrink-0" />
            <span>Imprevisto</span>
          </button>
        </div>

        <!-- Folha Navegar ▾ -->
        <div
          v-if="showNavSheet && snapshot.nextStop && nextStopGpsLinks"
          class="rounded-xl bg-slate-950 border border-cyan-400/45 p-2.5 space-y-2"
          role="region"
          aria-label="Opções de navegação"
        >
          <a
            v-if="nextStopGpsLinks.hasCoordinates"
            :href="nextStopGpsLinks.nativeGoogleMapsUrl"
            :target="isExternalHttpUrl(nextStopGpsLinks.nativeGoogleMapsUrl) ? '_blank' : undefined"
            :rel="isExternalHttpUrl(nextStopGpsLinks.nativeGoogleMapsUrl) ? 'noopener noreferrer' : undefined"
            class="w-full min-h-12 px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/60 hover:bg-emerald-500/30 text-emerald-100 text-xs font-extrabold flex items-center justify-center gap-2"
          >
            <Navigation class="w-4 h-4 shrink-0" />
            GPS Offline (Maps)
          </a>

          <div class="grid grid-cols-2 gap-2">
            <a
              :href="nextStopGpsLinks.webGoogleMapsUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="min-h-12 px-3 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <MapPin class="w-4 h-4 shrink-0" />
              Maps Online
              <ExternalLink class="w-3 h-3 shrink-0" />
            </a>
            <a
              :href="nextStopGpsLinks.wazeUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="min-h-12 px-3 rounded-lg bg-slate-900 border border-slate-700 hover:border-sky-400/60 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Compass class="w-4 h-4 shrink-0" />
              Waze
              <ExternalLink class="w-3 h-3 shrink-0" />
            </a>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="min-h-11 px-3 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
              @click="emit('copyGps', snapshot.nextStop)"
            >
              <MapPin class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              Copiar GPS
            </button>
            <button
              type="button"
              class="min-h-11 px-3 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
              @click="emit('copyLink', snapshot.nextStop)"
            >
              <Copy class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              Copiar Link
            </button>
          </div>

          <a
            v-if="remainingDayRouteUrl"
            :href="remainingDayRouteUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="w-full min-h-11 px-3 rounded-lg bg-slate-900 border border-cyan-500/40 hover:border-cyan-400 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <RouteIcon class="w-4 h-4 shrink-0" />
            {{
              remainingDayIsPartial
                ? `Rota Restante · Dia ${snapshot.activeDayNumber} (Maps)`
                : `Rota do Dia ${snapshot.activeDayNumber} (Maps)`
            }}
            <ExternalLink class="w-3 h-3 shrink-0" />
          </a>
        </div>

        <!-- Rodapé rápido: Avisar família (WhatsApp) + Só Check-in / Pular -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex-1 flex items-center gap-1.5 min-w-45">
            <a
              v-if="isOnline"
              :href="whatsappUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="flex-1 min-h-11 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 hover:bg-emerald-500/25 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle class="w-4 h-4 shrink-0" />
              Avisar família
            </a>
            <button
              type="button"
              class="min-h-11 px-3 rounded-xl bg-slate-950/90 border border-slate-700 hover:border-emerald-400/50 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
              :class="!isOnline ? 'flex-1' : 'shrink-0'"
              :title="isOnline ? 'Copiar texto de status da viagem' : 'Copiar status para colar no WhatsApp/SMS'"
              @click="handleCopyFamily"
            >
              <Check v-if="copiedFamily" class="w-4 h-4 text-emerald-300 shrink-0" />
              <Copy v-else class="w-4 h-4 text-emerald-300 shrink-0" />
              <span v-if="!isOnline">
                {{ copiedFamily ? 'Aviso copiado!' : 'Copiar aviso p/ família' }}
              </span>
            </button>
          </div>

          <button
            v-if="snapshot.nextStop && snapshot.nextStop.tipo === 'abastecimento'"
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-950/90 border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
            @click="emit('checkin', snapshot.nextStop)"
          >
            <Camera class="w-3.5 h-3.5 text-cyan-400" />
            Só Check-in
          </button>

          <button
            v-else-if="snapshot.nextStop"
            type="button"
            class="min-h-11 px-3 rounded-xl bg-amber-500/15 border border-amber-400/50 hover:bg-amber-500/25 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5"
            @click="emit('openFuelGeneric')"
          >
            <Fuel class="w-3.5 h-3.5" />
            Abastecer
          </button>

          <button
            v-if="snapshot.nextStop && !isNextStopProtected"
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-950/90 border border-slate-700 hover:border-amber-400/50 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5"
            @click="emit('skipStop', snapshot.nextStop)"
          >
            <SkipForward class="w-3.5 h-3.5" />
            Pular
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

