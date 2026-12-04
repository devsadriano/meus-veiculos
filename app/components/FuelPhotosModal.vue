<script setup lang="ts">
import { ImageOff, LoaderCircle, X } from 'lucide-vue-next'
import type { FuelEntryRecord } from '~/utils/fuelCalculations'

const entry = defineModel<FuelEntryRecord | null>('entry', { required: true })

const { getSignedPhotoUrls } = useFuelStats()

const loading = ref(false)
const errorMsg = ref<string | null>(null)
const bombaUrl = ref<string | null>(null)
const painelUrl = ref<string | null>(null)
const isLocalBlob = ref(false)

function revokeLocalUrls() {
  if (!import.meta.client || !isLocalBlob.value) {
    return
  }
  if (bombaUrl.value?.startsWith('blob:')) {
    URL.revokeObjectURL(bombaUrl.value)
  }
  if (painelUrl.value?.startsWith('blob:')) {
    URL.revokeObjectURL(painelUrl.value)
  }
}

watch(entry, async (current) => {
  revokeLocalUrls()
  bombaUrl.value = null
  painelUrl.value = null
  isLocalBlob.value = false
  errorMsg.value = null

  if (!current) {
    return
  }

  loading.value = true
  try {
    const urls = await getSignedPhotoUrls(current)
    bombaUrl.value = urls.bombaUrl
    painelUrl.value = urls.painelUrl
    isLocalBlob.value = urls.isLocalBlob
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Não foi possível carregar as fotos.'
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  revokeLocalUrls()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="entry"
      class="fixed inset-0 z-50 bg-slate-950/95 text-slate-50 overflow-y-auto pt-safe pb-safe"
      role="dialog"
      aria-modal="true"
      aria-label="Fotos do abastecimento"
    >
      <div class="w-full max-w-lg mx-auto px-4 py-4 space-y-4">
        <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div class="min-w-0">
            <h2 class="text-lg font-extrabold text-slate-50 truncate">
              Fotos do Abastecimento
            </h2>
            <p class="text-xs text-slate-400 truncate">
              {{ entry.posto_nome || 'Registro salvo' }}
              <span v-if="entry.odo_km !== null"> · {{ entry.odo_km.toLocaleString('pt-BR') }} km</span>
            </p>
          </div>

          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300 hover:text-slate-50 shrink-0"
            aria-label="Fechar fotos"
            @click="entry = null"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div v-if="loading" class="py-12 flex flex-col items-center gap-3 text-slate-400 text-sm">
          <LoaderCircle class="w-7 h-7 text-cyan-400 animate-spin" />
          <span>Gerando acesso seguro às imagens...</span>
        </div>

        <div
          v-else-if="errorMsg"
          class="rounded-2xl bg-red-500/15 border border-red-500/40 p-4 text-sm text-red-200"
        >
          {{ errorMsg }}
        </div>

        <div
          v-else-if="!bombaUrl && !painelUrl"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center space-y-2 text-slate-400"
        >
          <ImageOff class="w-8 h-8 mx-auto text-slate-500" />
          <p class="text-sm">Nenhuma foto disponível para este lançamento.</p>
        </div>

        <div v-else class="space-y-4">
          <div v-if="bombaUrl" class="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2">
            <p class="text-xs font-bold uppercase tracking-wider text-cyan-300">
              1. Foto da Bomba
            </p>
            <img
              :src="bombaUrl"
              alt="Foto da bomba de combustível"
              class="w-full max-h-96 object-contain rounded-xl bg-slate-950"
            />
          </div>

          <div v-if="painelUrl" class="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2">
            <p class="text-xs font-bold uppercase tracking-wider text-amber-300">
              2. Foto do Painel
            </p>
            <img
              :src="painelUrl"
              alt="Foto do painel do veículo"
              class="w-full max-h-96 object-contain rounded-xl bg-slate-950"
            />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

