<script setup lang="ts">
import {
  BookOpen,
  Calendar,
  Check,
  Copy,
  Download,
  LoaderCircle,
  MapPin,
  Save,
  Share2,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-vue-next'
import {
  getStopTypeLabel,
  getTripDateRangeSummary,
  type TripPhotoRecord,
  type TripRecord,
  type TripStopRecord,
  type TripSummaryMetrics,
} from '~/utils/tripHelpers'
import {
  TRIP_STORY_STYLE_OPTIONS,
  buildTripStoryAiPayload,
  buildTripStoryChapters,
  buildTripStoryPlainText,
  type TripStoryStyle,
} from '~/utils/tripStory'
import { downloadTripStoryPdf } from '~/utils/tripStoryPdf'

const isOpen = defineModel<boolean>({ required: true })

const props = defineProps<{
  trip: TripRecord
  vehicleLabel: string
  metrics: TripSummaryMetrics
  stops: readonly TripStopRecord[]
  photos: readonly TripPhotoRecord[]
  signedUrls: Readonly<Record<string, string>>
  isOnline: boolean
}>()

const emit = defineEmits<{
  notify: [message: string]
  error: [message: string]
}>()

const { saveTripStory } = useTrips()
const { getPendingPhotosForTrip } = useTripQueue()

const selectedStyle = ref<TripStoryStyle>('diario')
const narrativeDraft = ref('')
const generatingAi = ref(false)
const savingNarrative = ref(false)
const exportingPdf = ref(false)
const copiedText = ref(false)
const localError = ref<string | null>(null)
const pendingUrls = ref<Record<string, string>>({})

const canNativeShare = computed(() => import.meta.client && typeof navigator.share === 'function')

const pendingPhotoItems = computed(() => getPendingPhotosForTrip(props.trip.id))

watch(
  pendingPhotoItems,
  (items) => {
    if (!import.meta.client) {
      return
    }
    const next: Record<string, string> = {}
    const activeIds = new Set(items.map((i) => i.id))
    for (const [id, url] of Object.entries(pendingUrls.value)) {
      if (!activeIds.has(id)) {
        URL.revokeObjectURL(url)
      } else {
        next[id] = url
      }
    }
    for (const item of items) {
      if (!next[item.id] && item.photoBlob) {
        next[item.id] = URL.createObjectURL(item.photoBlob)
      }
    }
    pendingUrls.value = next
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (!import.meta.client) {
    return
  }
  for (const url of Object.values(pendingUrls.value)) {
    URL.revokeObjectURL(url)
  }
})

watch(
  () => [isOpen.value, props.trip.id, props.trip.historia_gerada] as const,
  ([open]) => {
    if (open) {
      narrativeDraft.value = props.trip.historia_gerada ?? ''
      localError.value = null
    }
  },
  { immediate: true },
)

const storyResult = computed(() => {
  const pendingMapped = pendingPhotoItems.value.map((item) => ({
    id: item.id,
    paradaId: item.actionType === 'stop_checkin' ? item.stopId : item.paradaId,
    url: pendingUrls.value[item.id] ?? null,
    blob: item.photoBlob ?? null,
    legenda: item.legenda,
    capturadaEm: item.capturadaEm ?? item.createdAtLocal,
  }))
  return buildTripStoryChapters(
    props.trip,
    props.stops,
    props.photos,
    props.signedUrls,
    pendingMapped,
  )
})

const dateSummary = computed(() => getTripDateRangeSummary(props.trip, props.stops))

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

const plainTextStory = computed(() => {
  return buildTripStoryPlainText(
    props.trip,
    props.vehicleLabel,
    props.metrics,
    storyResult.value.chapters,
    narrativeDraft.value,
  )
})

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return ''
  }
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return ''
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d)
}

async function copyFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback para WebViews mobile
    }
  }
  if (typeof document === 'undefined') {
    return false
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.top = '0'
  ta.style.left = '-9999px'
  ta.style.fontSize = '16px'
  document.body.appendChild(ta)
  try {
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(ta)
  }
}

async function handleGenerateAiStory() {
  if (!props.isOnline || generatingAi.value) {
    return
  }
  generatingAi.value = true
  localError.value = null
  try {
    const payload = buildTripStoryAiPayload(
      props.trip,
      props.vehicleLabel,
      props.metrics,
      storyResult.value,
      selectedStyle.value,
    )
    const res = await $fetch<{ story: string; style: TripStoryStyle }>('/api/trip-story', {
      method: 'POST',
      body: payload,
    })
    narrativeDraft.value = res.story
    await saveTripStory(props.trip, res.story)
    emit('notify', 'História da viagem gerada e salva!')
  } catch (err: unknown) {
    const fetchErr = err as { data?: { message?: string }; message?: string }
    localError.value =
      fetchErr?.data?.message || fetchErr?.message || 'Não foi possível gerar a narrativa agora.'
  } finally {
    generatingAi.value = false
  }
}

async function handleSaveNarrative() {
  savingNarrative.value = true
  localError.value = null
  try {
    await saveTripStory(props.trip, narrativeDraft.value)
    emit('notify', 'Narrativa salva na viagem.')
  } catch (err) {
    localError.value = err instanceof Error ? err.message : 'Erro ao salvar narrativa.'
  } finally {
    savingNarrative.value = false
  }
}

async function handleCopyText() {
  const ok = await copyFallback(plainTextStory.value)
  if (!ok) {
    localError.value = 'Não foi possível copiar o texto automaticamente.'
    return
  }
  copiedText.value = true
  setTimeout(() => {
    copiedText.value = false
  }, 2200)
}

async function handleShare() {
  if (!canNativeShare.value) {
    await handleCopyText()
    return
  }
  try {
    await navigator.share({
      title: `História: ${props.trip.titulo}`,
      text: plainTextStory.value,
    })
  } catch {
    // Cancelado pelo usuário
  }
}

async function handleExportPdf() {
  if (exportingPdf.value) {
    return
  }
  exportingPdf.value = true
  localError.value = null
  try {
    await downloadTripStoryPdf({
      trip: props.trip,
      vehicleLabel: props.vehicleLabel,
      metrics: props.metrics,
      story: storyResult.value,
      narrative: narrativeDraft.value,
      includeImages: true,
    })
    emit('notify', 'PDF ilustrado da História da Viagem baixado!')
  } catch (err) {
    localError.value = err instanceof Error ? err.message : 'Erro ao gerar PDF da viagem.'
  } finally {
    exportingPdf.value = false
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
      aria-label="História da Viagem"
    >
      <div class="w-full max-w-3xl mx-auto space-y-4 pb-8">
        <!-- Cabeçalho fixo visual -->
        <div class="flex items-start justify-between gap-3">
          <div class="space-y-0.5 min-w-0">
            <span class="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-cyan-400">
              <BookOpen class="w-3.5 h-3.5" />
              História da Viagem · {{ vehicleLabel }}
            </span>
            <h2 class="text-lg sm:text-xl font-extrabold text-slate-50 leading-tight">
              {{ trip.titulo }}
            </h2>
            <p v-if="trip.origem || trip.destino || dateSummary.rangeLabel" class="text-xs text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span v-if="trip.origem || trip.destino">
                {{ trip.origem || 'Origem' }} → {{ trip.destino || 'Destino' }}
              </span>
              <span v-if="dateSummary.rangeLabel" class="inline-flex items-center gap-1 text-cyan-200 tabular-nums">
                <Calendar class="w-3 h-3" />
                {{ dateSummary.rangeLabel }}
              </span>
            </p>
          </div>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-slate-50 flex items-center justify-center shrink-0"
            aria-label="Fechar história"
            @click="isOpen = false"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Barra de ações -->
        <div class="grid grid-cols-3 gap-2">
          <button
            type="button"
            :disabled="exportingPdf"
            class="min-h-11 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            @click="handleExportPdf"
          >
            <LoaderCircle v-if="exportingPdf" class="w-4 h-4 animate-spin" />
            <Download v-else class="w-4 h-4" />
            {{ exportingPdf ? 'Gerando...' : 'Baixar PDF' }}
          </button>

          <button
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 transition"
            @click="handleCopyText"
          >
            <Check v-if="copiedText" class="w-4 h-4 text-emerald-400" />
            <Copy v-else class="w-4 h-4 text-cyan-400" />
            {{ copiedText ? 'Copiado!' : 'Copiar' }}
          </button>

          <button
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 transition"
            @click="handleShare"
          >
            <Share2 class="w-4 h-4 text-cyan-400" />
            Compartilhar
          </button>
        </div>

        <div
          v-if="localError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
        >
          {{ localError }}
        </div>

        <!-- KPIs da Jornada -->
        <section class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3">
            <span class="block text-[10px] font-bold uppercase text-slate-400">Distância</span>
            <strong class="text-base font-extrabold text-slate-50">
              {{
                metrics.distanciaKm !== null
                  ? `${metrics.distanciaKm.toLocaleString('pt-BR')} km`
                  : trip.km_estimado
                    ? `~${trip.km_estimado.toLocaleString('pt-BR')} km`
                    : '—'
              }}
            </strong>
          </div>
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3">
            <span class="block text-[10px] font-bold uppercase text-slate-400">Média real</span>
            <strong class="text-base font-extrabold text-emerald-300">
              {{ metrics.mediaKmPorL !== null ? `${metrics.mediaKmPorL.toFixed(2).replace('.', ',')} km/L` : '—' }}
            </strong>
          </div>
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3">
            <span class="block text-[10px] font-bold uppercase text-slate-400">Total viagem</span>
            <strong class="text-base font-extrabold text-cyan-300">
              {{ currencyFormatter.format(metrics.totalGastoGeral) }}
            </strong>
          </div>
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3">
            <span class="block text-[10px] font-bold uppercase text-slate-400">Diário</span>
            <strong class="text-base font-extrabold text-amber-300">
              {{ metrics.paradasConcluidas }}/{{ metrics.totalParadas }} · {{ storyResult.totalPhotos }} foto(s)
            </strong>
          </div>
        </section>

        <!-- Bloco Narrativa (IA opcional + edição manual) -->
        <section class="rounded-2xl bg-slate-900 border border-cyan-500/35 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Sparkles class="w-4 h-4" />
                Narrativa da Viagem (opcional)
              </h3>
              <p class="text-[11px] text-slate-400">
                Gere um texto a partir dos seus relatos reais e fotos ou escreva do seu jeito.
              </p>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="opt in TRIP_STORY_STYLE_OPTIONS"
              :key="opt.value"
              type="button"
              class="px-3 py-1.5 rounded-lg border text-[11px] font-bold transition"
              :class="
                selectedStyle === opt.value
                  ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
              "
              :title="opt.hint"
              @click="selectedStyle = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              :disabled="!isOnline || generatingAi"
              class="min-h-10 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 transition disabled:opacity-50"
              @click="handleGenerateAiStory"
            >
              <LoaderCircle v-if="generatingAi" class="w-4 h-4 animate-spin" />
              <Sparkles v-else class="w-4 h-4" />
              {{ generatingAi ? 'Escrevendo história...' : narrativeDraft.trim() ? 'Reescrever com IA' : 'Gerar história com IA' }}
            </button>

            <span v-if="!isOnline" class="text-[11px] text-amber-200 inline-flex items-center gap-1">
              <WifiOff class="w-3.5 h-3.5" />
              Offline (edição manual e PDF continuam funcionando)
            </span>
          </div>

          <textarea
            v-model="narrativeDraft"
            rows="5"
            placeholder="Sua história aparecerá aqui após gerar com IA — ou escreva livremente o resumo da expedição..."
            class="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 leading-relaxed focus:outline-none focus:border-cyan-400"
          />

          <div class="flex justify-end">
            <button
              type="button"
              :disabled="savingNarrative"
              class="min-h-10 px-4 rounded-xl bg-slate-950 border border-cyan-500/45 hover:border-cyan-400 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              @click="handleSaveNarrative"
            >
              <LoaderCircle v-if="savingNarrative" class="w-3.5 h-3.5 animate-spin" />
              <Save v-else class="w-3.5 h-3.5" />
              {{ savingNarrative ? 'Salvando...' : 'Salvar narrativa' }}
            </button>
          </div>
        </section>

        <!-- Linha do Tempo Ilustrada -->
        <section class="space-y-4">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-300 px-1">
            Linha do Tempo · Capítulos por Dia
          </h3>

          <div
            v-if="storyResult.chapters.length === 0"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
          >
            Nenhuma parada registrada nesta viagem ainda.
          </div>

          <div
            v-for="chapter in storyResult.chapters"
            :key="chapter.dayNumber"
            class="space-y-3"
          >
            <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
              <span class="text-xs font-extrabold uppercase tracking-wider text-cyan-300 tabular-nums">
                Dia {{ chapter.dayNumber }}
                <span v-if="chapter.dateLabel" class="text-slate-200 normal-case font-bold">
                  · {{ chapter.dateLabel }}
                </span>
              </span>
              <span class="text-[11px] text-slate-400">
                {{ chapter.entries.length }} parada(s)
              </span>
            </div>

            <div class="relative pl-4 border-l-2 border-slate-800 space-y-3 ml-2">
              <article
                v-for="{ stop, photos } in chapter.entries"
                :key="stop.id"
                class="relative rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
                :class="stop.checkin_em ? 'border-emerald-500/40' : 'border-slate-800'"
              >
                <span
                  class="absolute -left-[23px] top-4 w-3 h-3 rounded-full border-2 border-slate-950"
                  :class="stop.checkin_em ? 'bg-emerald-400' : 'bg-slate-600'"
                />

                <div class="space-y-0.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-sm font-extrabold text-slate-50">
                      {{ stop.titulo }}
                    </h4>
                    <span
                      v-if="stop.checkin_em"
                      class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold tabular-nums"
                    >
                      ✓ {{ formatDateTime(stop.checkin_em) }}
                      <template v-if="stop.checkin_odo_km !== null">
                        · {{ stop.checkin_odo_km.toLocaleString('pt-BR') }} km
                      </template>
                    </span>
                  </div>
                  <p class="text-[11px] text-slate-400">
                    {{ getStopTypeLabel(stop.tipo) }}
                    <span v-if="stop.km_previsto !== null" class="tabular-nums">
                      · Km {{ stop.km_previsto.toLocaleString('pt-BR') }}
                    </span>
                  </p>
                  <p v-if="stop.local_busca" class="text-[11px] text-slate-300 flex items-start gap-1 leading-snug">
                    <MapPin class="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                    <span>{{ stop.local_busca }}</span>
                  </p>
                </div>

                <blockquote
                  v-if="stop.relato?.trim()"
                  class="border-l-2 border-cyan-400/70 bg-slate-950/70 rounded-r-xl px-3 py-2 text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line"
                >
                  {{ stop.relato }}
                </blockquote>
                <p v-else-if="stop.observacoes" class="text-xs text-slate-400 leading-relaxed">
                  {{ stop.observacoes }}
                </p>

                <div
                  v-if="photos.length > 0"
                  class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5"
                >
                  <figure
                    v-for="ph in photos"
                    :key="ph.id"
                    class="rounded-xl overflow-hidden bg-slate-950 border border-slate-800"
                  >
                    <div class="relative aspect-4/3 bg-slate-950">
                      <img
                        v-if="ph.url"
                        :src="ph.url"
                        :alt="ph.legenda || stop.titulo"
                        class="w-full h-full object-cover"
                      />
                      <span
                        v-if="ph.isPending"
                        class="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-extrabold"
                      >
                        Offline
                      </span>
                    </div>
                    <figcaption v-if="ph.legenda" class="px-2 py-1 text-[10px] text-slate-300 truncate">
                      {{ ph.legenda }}
                    </figcaption>
                  </figure>
                </div>
              </article>
            </div>
          </div>

          <!-- Outras fotos do álbum -->
          <div v-if="storyResult.loosePhotos.length > 0" class="space-y-2.5 pt-2">
            <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-300 px-1">
              Outros Momentos do Álbum ({{ storyResult.loosePhotos.length }})
            </h4>
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              <figure
                v-for="ph in storyResult.loosePhotos"
                :key="ph.id"
                class="rounded-xl overflow-hidden bg-slate-900 border border-slate-800"
              >
                <div class="relative aspect-4/3 bg-slate-950">
                  <img
                    v-if="ph.url"
                    :src="ph.url"
                    :alt="ph.legenda || 'Momento da viagem'"
                    class="w-full h-full object-cover"
                  />
                </div>
                <figcaption v-if="ph.legenda" class="px-2 py-1 text-[10px] text-slate-300 truncate">
                  {{ ph.legenda }}
                </figcaption>
              </figure>
            </div>
          </div>
        </section>
      </div>
    </div>
  </Teleport>
</template>

