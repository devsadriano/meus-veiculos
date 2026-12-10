<script setup lang="ts">
import { AlertTriangle, LoaderCircle, X } from 'lucide-vue-next'
import { parsePtBrNumber } from '~/utils/fuelCalculations'
import {
  DOCUMENT_TYPE_OPTIONS,
  type VehicleDocumentRecord,
  type VehicleDocumentType,
} from '~/utils/vehicleLifecycle'

const props = defineProps<{
  modelValue: boolean
  vehicleId: string
  editingDoc: VehicleDocumentRecord | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [message: string]
}>()

const { createDocument, updateDocument } = useVehicleLifecycle()

const tipo = ref<VehicleDocumentType>('seguro')
const titulo = ref('')
const entidade = ref('')
const numeroDocumento = ref('')
const telefoneEmergencia = ref('')
const dataInicio = ref('')
const dataVencimento = ref('')
const valorStr = ref('')
const observacoes = ref('')

const saving = ref(false)
const errorMsg = ref<string | null>(null)

watch(
  () => [props.modelValue, props.editingDoc] as const,
  ([open, doc]) => {
    if (!open) {
      return
    }
    errorMsg.value = null
    if (doc) {
      tipo.value = (doc.tipo as VehicleDocumentType) || 'seguro'
      titulo.value = doc.titulo
      entidade.value = doc.entidade ?? ''
      numeroDocumento.value = doc.numero_documento ?? ''
      telefoneEmergencia.value = doc.telefone_emergencia ?? ''
      dataInicio.value = doc.data_inicio ? doc.data_inicio.slice(0, 10) : ''
      dataVencimento.value = doc.data_vencimento ? doc.data_vencimento.slice(0, 10) : ''
      valorStr.value = doc.valor !== null ? Number(doc.valor).toFixed(2).replace('.', ',') : ''
      observacoes.value = doc.observacoes ?? ''
    } else {
      tipo.value = 'seguro'
      titulo.value = ''
      entidade.value = ''
      numeroDocumento.value = ''
      telefoneEmergencia.value = ''
      dataInicio.value = ''
      dataVencimento.value = ''
      valorStr.value = ''
      observacoes.value = ''
    }
  },
  { immediate: true },
)

async function handleSubmit() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para salvar documento.'
    return
  }

  const trimmedTitle = titulo.value.trim()
  if (!trimmedTitle) {
    errorMsg.value = 'Informe um título (ex.: Seguro Porto Seguro).'
    return
  }

  const valorNum = valorStr.value.trim() ? parsePtBrNumber(valorStr.value) : null
  if (valorStr.value.trim() && (valorNum === null || valorNum < 0)) {
    errorMsg.value = 'Informe um valor válido.'
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    const payload = {
      tipo: tipo.value,
      titulo: trimmedTitle,
      entidade: entidade.value.trim() || null,
      numero_documento: numeroDocumento.value.trim() || null,
      telefone_emergencia: telefoneEmergencia.value.trim() || null,
      data_inicio: dataInicio.value || null,
      data_vencimento: dataVencimento.value || null,
      valor: valorNum !== null ? Number(valorNum.toFixed(2)) : null,
      observacoes: observacoes.value.trim() || null,
    }

    if (props.editingDoc) {
      await updateDocument(props.editingDoc, payload)
      emit('saved', `Documento "${trimmedTitle}" atualizado.`)
    } else {
      await createDocument(props.vehicleId, payload)
      emit('saved', `Documento "${trimmedTitle}" salvo (disponível offline na estrada).`)
    }
    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao salvar documento.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Seguro ou documento do veículo"
    >
      <form
        class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 shadow-2xl my-auto max-h-[88vh] overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 class="text-lg font-extrabold text-slate-50">
            {{ editingDoc ? 'Editar Seguro / Documento' : 'Novo Seguro / Documento' }}
          </h2>
          <button
            type="button"
            class="min-h-10 min-w-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center"
            @click="emit('update:modelValue', false)"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div
          v-if="errorMsg"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3 py-2.5 text-xs text-red-200 flex items-center gap-2"
          role="alert"
        >
          <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Tipo</label>
            <select
              v-model="tipo"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option v-for="opt in DOCUMENT_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Valor anual (R$)</label>
            <input
              v-model="valorStr"
              type="text"
              inputmode="decimal"
              placeholder="0,00"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
            />
          </div>
        </div>

        <div class="space-y-1">
          <label class="block text-xs font-semibold text-slate-300">Título *</label>
          <input
            v-model="titulo"
            type="text"
            required
            placeholder="Ex.: Seguro Total / Licenciamento 2027"
            class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Seguradora / Órgão</label>
            <input
              v-model="entidade"
              type="text"
              placeholder="Ex.: Suhai / Detran-MS"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>

          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Nº Apólice / Doc.</label>
            <input
              v-model="numeroDocumento"
              type="text"
              placeholder="Ex.: AP-987654"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>
        </div>

        <div class="space-y-1">
          <label class="block text-xs font-semibold text-slate-300">
            Telefone Assistência 24h / Guincho (salvo offline)
          </label>
          <input
            v-model="telefoneEmergencia"
            type="tel"
            placeholder="Ex.: 0800 727 0800"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Início vigência</label>
            <input
              v-model="dataInicio"
              type="date"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Vencimento</label>
            <input
              v-model="dataVencimento"
              type="date"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>
        </div>

        <textarea
          v-model="observacoes"
          rows="2"
          placeholder="Cobertura, franquia, limite de km de guincho..."
          class="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 resize-y"
        />

        <button
          type="submit"
          :disabled="saving || !isOnline"
          class="w-full min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
          {{ saving ? 'Salvando...' : editingDoc ? 'Salvar Documento' : 'Salvar Documento' }}
        </button>
      </form>
    </div>
  </Teleport>
</template>

