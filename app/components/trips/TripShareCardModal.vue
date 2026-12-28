<script setup lang="ts">
import { BookOpen, Calendar, Check, Compass, Copy, Share2, X } from 'lucide-vue-next'
import {
  buildTripShareText,
  getTripDateRangeSummary,
  type TripPhotoRecord,
  type TripRecord,
  type TripStopRecord,
  type TripSummaryMetrics,
} from '~/utils/tripHelpers'

const isOpen = defineModel<boolean>({ required: true })

const props = defineProps<{
  trip: TripRecord
  vehicleLabel: string
  metrics: TripSummaryMetrics
  stops: readonly TripStopRecord[]
  photos: readonly TripPhotoRecord[]
  signedUrls: Readonly<Record<string, string>>
}>()

const emit = defineEmits<{
  openStory: []
}>()

const copied = ref(false)
const canNativeShare = computed(() => import.meta.client && typeof navigator.share === 'function')

const previewPhotos = computed(() => {
  return props.photos
    .map((p) => props.signedUrls[p.foto_url])
    .filter((url): url is string => Boolean(url))
    .slice(0, 4)
})

const shareText = computed(() => {
  return buildTripShareText(props.trip, props.vehicleLabel, props.metrics, props.stops)
})

const dateSummary = computed(() => getTripDateRangeSummary(props.trip, props.stops))

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

async function handleCopy() {
  if (!import.meta.client || !navigator.clipboard) {
    return
  }
  await navigator.clipboard.writeText(shareText.value)
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 2000)
}

async function handleShare() {
  if (!canNativeShare.value) {
    await handleCopy()
    return
  }
  try {
    await navigator.share({
      title: props.trip.titulo,
      text: shareText.value,
    })
  } catch {
    // Usuário cancelou
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Resumo compartilhável da viagem"
    >
      <div class="w-full max-w-md space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-extrabold text-slate-50">
            Cartão Resumo da Viagem
          </h2>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center"
            @click="isOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Cartão visual estilo Relive -->
        <div class="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/60 border border-cyan-500/40 p-5 space-y-4 shadow-2xl">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-0.5 min-w-0">
              <span class="text-[10px] font-extrabold uppercase tracking-widest text-cyan-400">
                Meus Veículos · {{ vehicleLabel }}
              </span>
              <h3 class="text-xl font-extrabold text-slate-50 leading-tight">
                {{ trip.titulo }}
              </h3>
              <p v-if="trip.origem || trip.destino" class="text-xs text-slate-300">
                {{ trip.origem || 'Origem' }} → {{ trip.destino || 'Destino' }}
              </p>
              <p v-if="dateSummary.rangeLabel" class="text-[11px] font-semibold text-cyan-200 flex items-center gap-1.5 pt-0.5 tabular-nums">
                <Calendar class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{{ dateSummary.rangeLabel }}</span>
              </p>
            </div>
            <div class="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <Compass class="w-5 h-5 text-cyan-300" />
            </div>
          </div>

          <div v-if="previewPhotos.length > 0" class="grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden">
            <img
              v-for="(url, idx) in previewPhotos"
              :key="idx"
              :src="url"
              alt="Foto da viagem"
              class="w-full h-24 object-cover"
            />
          </div>

          <div class="grid grid-cols-2 gap-2.5 tabular-nums">
            <div class="rounded-2xl bg-slate-950/80 border border-slate-800 p-3">
              <span class="block text-[10px] uppercase text-slate-400">Distância</span>
              <strong class="text-lg font-extrabold text-slate-50">
                {{
                  metrics.distanciaKm !== null
                    ? `${metrics.distanciaKm.toLocaleString('pt-BR')} km`
                    : trip.km_estimado
                      ? `~${trip.km_estimado.toLocaleString('pt-BR')} km`
                      : '—'
                }}
              </strong>
            </div>
            <div class="rounded-2xl bg-slate-950/80 border border-slate-800 p-3">
              <span class="block text-[10px] uppercase text-slate-400">Média</span>
              <strong class="text-lg font-extrabold text-emerald-300">
                {{ metrics.mediaKmPorL !== null ? `${metrics.mediaKmPorL.toFixed(2).replace('.', ',')} km/L` : '—' }}
              </strong>
            </div>
            <div class="rounded-2xl bg-slate-950/80 border border-slate-800 p-3">
              <span class="block text-[10px] uppercase text-slate-400">Total viagem</span>
              <strong class="text-lg font-extrabold text-cyan-300">
                {{ currencyFormatter.format(metrics.totalGastoGeral) }}
              </strong>
            </div>
            <div class="rounded-2xl bg-slate-950/80 border border-slate-800 p-3">
              <span class="block text-[10px] uppercase text-slate-400">Paradas</span>
              <strong class="text-lg font-extrabold text-amber-300">
                {{ metrics.paradasConcluidas }}/{{ metrics.totalParadas }}
              </strong>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            class="min-h-12 rounded-2xl bg-slate-900 border border-slate-700 text-slate-100 font-bold text-xs flex items-center justify-center gap-2"
            @click="handleCopy"
          >
            <Check v-if="copied" class="w-4 h-4 text-emerald-400" />
            <Copy v-else class="w-4 h-4 text-cyan-400" />
            {{ copied ? 'Texto copiado!' : 'Copiar texto' }}
          </button>

          <button
            type="button"
            class="min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2"
            @click="handleShare"
          >
            <Share2 class="w-4 h-4" />
            Compartilhar
          </button>
        </div>

        <button
          type="button"
          class="w-full min-h-12 rounded-2xl bg-slate-900 border border-cyan-500/45 hover:border-cyan-400 text-cyan-200 font-extrabold text-xs flex items-center justify-center gap-2 transition"
          @click="isOpen = false; emit('openStory')"
        >
          <BookOpen class="w-4 h-4" />
          Ver História Completa & Baixar PDF
        </button>
      </div>
    </div>
  </Teleport>
</template>

