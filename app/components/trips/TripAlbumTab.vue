<script setup lang="ts">
import {
  Camera,
  ExternalLink,
  Image as ImageIcon,
  LoaderCircle,
  MapPin,
  Trash2,
  WifiOff,
  X,
} from 'lucide-vue-next'
import type { TripPhotoRecord, TripRecord, TripStopRecord } from '~/utils/tripHelpers'

const props = defineProps<{
  trip: TripRecord
  stops: readonly TripStopRecord[]
  photos: readonly TripPhotoRecord[]
  signedUrls: Readonly<Record<string, string>>
}>()

const emit = defineEmits<{
  notify: [message: string]
  error: [message: string]
}>()

const { processImageFile } = useImageExif()
const { addTripPhotos, deleteTripPhoto } = useTrips()
const { getPendingPhotosForTrip } = useTripQueue()

const cameraInputRef = ref<HTMLInputElement | null>(null)
const galleryInputRef = ref<HTMLInputElement | null>(null)

const selectedStopId = ref('')
const captionInput = ref('')
const uploading = ref(false)
const deletingId = ref<string | null>(null)

const lightboxItem = ref<{
  url: string
  legenda: string | null
  capturadaEm: string
  stopTitle: string | null
  latitude: number | null
  longitude: number | null
  remotePhoto: TripPhotoRecord | null
  isPending: boolean
} | null>(null)

const pendingBlobUrls = ref<Record<string, string>>({})

const pendingItems = computed(() => getPendingPhotosForTrip(props.trip.id))

watch(
  pendingItems,
  (items) => {
    if (!import.meta.client) {
      return
    }
    const next: Record<string, string> = {}
    const activeIds = new Set(items.map((i) => i.id))
    for (const [id, url] of Object.entries(pendingBlobUrls.value)) {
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
    pendingBlobUrls.value = next
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (!import.meta.client) {
    return
  }
  for (const url of Object.values(pendingBlobUrls.value)) {
    URL.revokeObjectURL(url)
  }
})

function getStopTitle(stopId: string | null): string | null {
  if (!stopId) {
    return null
  }
  return props.stops.find((s) => s.id === stopId)?.titulo ?? null
}

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return ''
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d)
}

async function handleSelectFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }

  uploading.value = true
  try {
    const processedList = []
    for (const file of files.slice(0, 8)) {
      const processed = await processImageFile(file)
      processedList.push({
        blob: processed.blob,
        legenda: captionInput.value.trim() || null,
        capturadaEm: processed.capturedAt,
        gps: processed.gps,
      })
    }

    const res = await addTripPhotos({
      trip: props.trip,
      paradaId: selectedStopId.value || null,
      photos: processedList,
    })

    captionInput.value = ''
    if (res.queued > 0 && res.uploaded > 0) {
      emit('notify', `${res.uploaded} foto(s) enviada(s) e ${res.queued} na fila offline.`)
    } else if (res.queued > 0) {
      emit('notify', `${res.queued} foto(s) salva(s) na fila offline.`)
    } else if (res.uploaded > 0) {
      emit('notify', `${res.uploaded} foto(s) adicionada(s) ao álbum da viagem.`)
    }
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Erro ao processar fotos.')
  } finally {
    uploading.value = false
  }
}

async function handleDeleteRemote(photo: TripPhotoRecord) {
  deletingId.value = photo.id
  try {
    await deleteTripPhoto(photo)
    lightboxItem.value = null
    emit('notify', 'Foto removida do álbum.')
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Erro ao remover foto.')
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <div class="space-y-3.5">
    <input
      ref="cameraInputRef"
      type="file"
      accept="image/*"
      capture="environment"
      class="hidden"
      @change="handleSelectFiles"
    />
    <input
      ref="galleryInputRef"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="handleSelectFiles"
    />

    <!-- Uploader do álbum -->
    <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
      <div class="space-y-1">
        <span class="block text-xs font-bold text-slate-200">
          Adicionar fotos da viagem
        </span>
        <span class="block text-[11px] text-slate-400">
          Data/hora e GPS (EXIF) são preservados mesmo offline.
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          v-model="selectedStopId"
          class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
        >
          <option value="">Momento livre (toda a viagem)</option>
          <option v-for="stop in stops" :key="stop.id" :value="stop.id">
            Parada: {{ stop.titulo }}
          </option>
        </select>

        <input
          v-model="captionInput"
          type="text"
          placeholder="Legenda opcional (ex.: Mirante)"
          class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
        />
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          :disabled="uploading"
          class="min-h-12 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-cyan-400 text-xs font-bold text-slate-200 flex items-center justify-center gap-2 transition disabled:opacity-50"
          @click="cameraInputRef?.click()"
        >
          <LoaderCircle v-if="uploading" class="w-4 h-4 text-cyan-400 animate-spin" />
          <Camera v-else class="w-4 h-4 text-cyan-400" />
          {{ uploading ? 'Processando...' : 'Câmera' }}
        </button>

        <button
          type="button"
          :disabled="uploading"
          class="min-h-12 rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400 text-xs font-bold text-slate-200 flex items-center justify-center gap-2 transition disabled:opacity-50"
          @click="galleryInputRef?.click()"
        >
          <ImageIcon class="w-4 h-4 text-cyan-400" />
          Da galeria
        </button>
      </div>
    </div>

    <!-- Estado vazio -->
    <div
      v-if="photos.length === 0 && pendingItems.length === 0"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
    >
      Nenhuma foto registrada nesta viagem ainda. Tire fotos nos check-ins ou adicione lembranças livres acima.
    </div>

    <!-- Grade de fotos -->
    <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 lg:gap-3">
      <!-- Pendentes offline -->
      <button
        v-for="pending in pendingItems"
        :key="`pending-${pending.id}`"
        type="button"
        class="rounded-2xl bg-slate-900 border border-amber-500/50 overflow-hidden text-left group"
        @click="
          pendingBlobUrls[pending.id] &&
          (lightboxItem = {
            url: pendingBlobUrls[pending.id]!,
            legenda: pending.legenda,
            capturadaEm: pending.capturadaEm ?? pending.createdAtLocal,
            stopTitle: getStopTitle(pending.actionType === 'stop_checkin' ? pending.stopId : pending.paradaId),
            latitude: pending.latitude,
            longitude: pending.longitude,
            remotePhoto: null,
            isPending: true,
          })
        "
      >
        <div class="relative aspect-square bg-slate-950">
          <img
            v-if="pendingBlobUrls[pending.id]"
            :src="pendingBlobUrls[pending.id]"
            alt="Foto pendente de sincronização"
            class="w-full h-full object-cover"
          />
          <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold inline-flex items-center gap-1">
            <WifiOff class="w-3 h-3" />
            Offline
          </span>
        </div>
        <div class="p-2 space-y-0.5">
          <p class="text-[11px] font-bold text-slate-200 truncate">
            {{ pending.legenda || getStopTitle(pending.actionType === 'stop_checkin' ? pending.stopId : pending.paradaId) || 'Foto da viagem' }}
          </p>
          <p class="text-[10px] text-slate-400 tabular-nums">
            {{ formatDateTime(pending.capturadaEm ?? pending.createdAtLocal) }}
          </p>
        </div>
      </button>

      <!-- Sincronizadas -->
      <button
        v-for="photo in photos"
        :key="photo.id"
        type="button"
        class="rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 overflow-hidden text-left transition"
        @click="
          signedUrls[photo.foto_url] &&
          (lightboxItem = {
            url: signedUrls[photo.foto_url]!,
            legenda: photo.legenda,
            capturadaEm: photo.capturada_em,
            stopTitle: getStopTitle(photo.parada_id),
            latitude: photo.latitude,
            longitude: photo.longitude,
            remotePhoto: photo,
            isPending: false,
          })
        "
      >
        <div class="relative aspect-square bg-slate-950 flex items-center justify-center">
          <img
            v-if="signedUrls[photo.foto_url]"
            :src="signedUrls[photo.foto_url]"
            :alt="photo.legenda || 'Foto da viagem'"
            class="w-full h-full object-cover"
          />
          <LoaderCircle v-else class="w-5 h-5 text-slate-600 animate-spin" />

          <span
            v-if="photo.parada_id"
            class="absolute bottom-1.5 left-1.5 max-w-[88%] truncate px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-700 text-cyan-300 text-[10px] font-bold"
          >
            {{ getStopTitle(photo.parada_id) }}
          </span>
        </div>

        <div class="p-2 space-y-0.5">
          <p class="text-[11px] font-bold text-slate-200 truncate">
            {{ photo.legenda || getStopTitle(photo.parada_id) || 'Registro da viagem' }}
          </p>
          <p class="text-[10px] text-slate-400 tabular-nums">
            {{ formatDateTime(photo.capturada_em) }}
          </p>
        </div>
      </button>
    </div>

    <!-- Lightbox -->
    <Teleport to="body">
      <div
        v-if="lightboxItem"
        class="fixed inset-0 z-50 bg-slate-950/95 p-4 pt-safe pb-safe flex flex-col justify-between"
        role="dialog"
        aria-modal="true"
        aria-label="Visualização de foto"
      >
        <div class="max-w-lg w-full mx-auto flex items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="text-sm font-extrabold text-slate-50 truncate">
              {{ lightboxItem.legenda || lightboxItem.stopTitle || 'Foto da viagem' }}
            </p>
            <p class="text-xs text-slate-400 tabular-nums">
              {{ formatDateTime(lightboxItem.capturadaEm) }}
              <span v-if="lightboxItem.stopTitle"> · {{ lightboxItem.stopTitle }}</span>
            </p>
          </div>
          <button
            type="button"
            class="min-h-11 min-w-11 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0"
            @click="lightboxItem = null"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="flex-1 flex items-center justify-center py-4 overflow-hidden">
          <img
            :src="lightboxItem.url"
            alt="Foto ampliada da viagem"
            class="max-h-full max-w-full rounded-2xl object-contain"
          />
        </div>

        <div class="max-w-lg w-full mx-auto flex items-center justify-between gap-2">
          <a
            v-if="lightboxItem.latitude !== null && lightboxItem.longitude !== null"
            :href="`https://www.google.com/maps/search/?api=1&query=${lightboxItem.latitude},${lightboxItem.longitude}`"
            target="_blank"
            rel="noopener noreferrer"
            class="min-h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <MapPin class="w-4 h-4" />
            Ver local no Maps
            <ExternalLink class="w-3.5 h-3.5" />
          </a>
          <span v-else class="text-xs text-slate-500">
            {{ lightboxItem.isPending ? 'Aguardando sincronização' : 'Sem GPS na foto' }}
          </span>

          <button
            v-if="lightboxItem.remotePhoto"
            type="button"
            :disabled="deletingId === lightboxItem.remotePhoto.id"
            class="min-h-11 px-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold inline-flex items-center gap-1.5"
            @click="handleDeleteRemote(lightboxItem.remotePhoto)"
          >
            <Trash2 class="w-4 h-4" />
            {{ deletingId === lightboxItem.remotePhoto.id ? 'Removendo...' : 'Excluir foto' }}
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

