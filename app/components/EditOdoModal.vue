<script setup lang="ts">
import { LoaderCircle, X } from 'lucide-vue-next'
import {
  findChronologicalOdoBounds,
  parsePtBrNumber,
  type FuelEntryRecord,
} from '~/utils/fuelCalculations'

const entry = defineModel<FuelEntryRecord | null>('entry', { required: true })

const emit = defineEmits<{
  updated: []
}>()

const { combinedEntries, updateMissingOdo } = useFuelStats()

const odoInput = ref('')
const saving = ref(false)
const errorMsg = ref<string | null>(null)

watch(entry, (current) => {
  errorMsg.value = null
  odoInput.value = current?.odo_km !== null && current?.odo_km !== undefined ? String(current.odo_km) : ''
})

const bounds = computed(() => {
  if (!entry.value) {
    return {
      prevOdoKm: null,
      nextOdoKm: null,
      anchorOdoKm: null,
      pendingLiters: 0,
      pendingCost: 0,
      pendingCount: 0,
      nextEntryLitros: null,
      nextEntryValorPago: null,
      nextEntryTanqueCheio: true,
      nextEntryFaltaPainel: false,
    }
  }
  return findChronologicalOdoBounds(
    combinedEntries.value,
    entry.value.veiculo_id,
    entry.value.data_hora,
    entry.value.id,
  )
})

const parsedOdo = computed(() => {
  const parsed = parsePtBrNumber(odoInput.value)
  return parsed !== null ? Math.round(parsed) : null
})

const inlineError = computed<string | null>(() => {
  if (!odoInput.value.trim()) {
    return null
  }
  const odoKm = parsedOdo.value
  if (odoKm === null || odoKm < 0) {
    return 'Informe um valor inteiro válido em km.'
  }
  if (bounds.value.prevOdoKm !== null && odoKm < bounds.value.prevOdoKm) {
    return `Não pode ser menor que o registro anterior (${bounds.value.prevOdoKm.toLocaleString('pt-BR')} km).`
  }
  if (bounds.value.nextOdoKm !== null && odoKm > bounds.value.nextOdoKm) {
    return `Não pode ser maior que o registro posterior (${bounds.value.nextOdoKm.toLocaleString('pt-BR')} km).`
  }
  return null
})

const canSave = computed(() => {
  return !saving.value && parsedOdo.value !== null && parsedOdo.value >= 0 && inlineError.value === null
})

async function handleSave() {
  if (!entry.value) {
    return
  }

  const odoKm = parsedOdo.value
  if (odoKm === null || odoKm < 0) {
    errorMsg.value = 'Informe um valor válido de odômetro em km.'
    return
  }
  if (inlineError.value) {
    errorMsg.value = inlineError.value
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    await updateMissingOdo(entry.value.id, odoKm)
    entry.value = null
    emit('updated')
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao atualizar odômetro.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="entry"
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Informar odômetro pendente"
    >
      <div
        class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
        @click="entry = null"
      />

      <div class="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-lg font-bold text-slate-50">
              Informar Odômetro
            </h2>
            <p class="text-xs text-slate-400">
              Ao preencher o km, o consumo acumulado será recalculado automaticamente.
            </p>
          </div>
          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center"
            aria-label="Fechar"
            @click="entry = null"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <form class="space-y-3" @submit.prevent="handleSave">
          <div class="space-y-1">
            <label for="edit-odo-input" class="block text-xs font-semibold text-slate-300">
              Odômetro (km) *
            </label>
            <input
              id="edit-odo-input"
              v-model="odoInput"
              type="text"
              inputmode="numeric"
              required
              :placeholder="bounds.prevOdoKm !== null ? `Mínimo: ${bounds.prevOdoKm}` : 'Ex.: 1785'"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border text-base text-slate-50 placeholder:text-slate-500 focus:outline-none tabular-nums"
              :class="inlineError ? 'border-red-500 focus:border-red-400' : 'border-slate-700 focus:border-cyan-400'"
            />
            <p v-if="inlineError" class="text-xs font-semibold text-red-300">
              {{ inlineError }}
            </p>
            <p
              v-else-if="bounds.prevOdoKm !== null || bounds.nextOdoKm !== null"
              class="text-[11px] text-slate-400 tabular-nums"
            >
              <template v-if="bounds.prevOdoKm !== null && bounds.nextOdoKm !== null">
                Faixa permitida: {{ bounds.prevOdoKm.toLocaleString('pt-BR') }} km a {{ bounds.nextOdoKm.toLocaleString('pt-BR') }} km
              </template>
              <template v-else-if="bounds.prevOdoKm !== null">
                Mínimo permitido: {{ bounds.prevOdoKm.toLocaleString('pt-BR') }} km
              </template>
              <template v-else-if="bounds.nextOdoKm !== null">
                Máximo permitido: {{ bounds.nextOdoKm.toLocaleString('pt-BR') }} km
              </template>
            </p>
          </div>

          <div
            v-if="errorMsg"
            class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
          >
            {{ errorMsg }}
          </div>

          <button
            type="submit"
            :disabled="!canSave"
            class="w-full min-h-13 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
          >
            <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
            <span>{{ saving ? 'Recalculando...' : 'Salvar e Recalcular' }}</span>
          </button>
        </form>
      </div>
    </div>
  </Teleport>
</template>
