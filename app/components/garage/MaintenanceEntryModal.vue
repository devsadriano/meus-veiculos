<script setup lang="ts">
import { AlertTriangle, Camera, FileText, LoaderCircle, Trash2, Upload, X } from 'lucide-vue-next'
import { parseOdoKmInput, parsePtBrNumber } from '~/utils/fuelCalculations'
import {
  MAINTENANCE_CATEGORY_OPTIONS,
  MAINTENANCE_TYPE_OPTIONS,
  type MaintenanceCategory,
  type MaintenanceEntryType,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
} from '~/utils/maintenanceCalculations'

export interface MaintenanceEntryPrefill {
  planoId: string | null
  titulo: string
  tipo: MaintenanceEntryType
  categoria: MaintenanceCategory
  marcoKm: number | null
  numeroOs?: string | null
  oficinaNome?: string | null
  dataRealizacao?: string | null
  odoKm?: number | null
  observacoes?: string | null
}

const props = defineProps<{
  modelValue: boolean
  vehicleId: string
  plans: readonly MaintenancePlanRecord[]
  currentOdoKm: number | null
  editingEntry: MaintenanceRecord | null
  prefill?: MaintenanceEntryPrefill | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [message: string]
}>()

const { createMaintenance, updateMaintenance } = useMaintenance()

const planoId = ref<string>('')
const titulo = ref('')
const tipo = ref<MaintenanceEntryType>('preventiva')
const categoria = ref<MaintenanceCategory>('revisao')
const dataRealizacao = ref('')
const odoKmStr = ref('')
const marcoKmStr = ref('')
const valorStr = ref('')
const oficinaNome = ref('')
const numeroOs = ref('')
const garantiaCarimbada = ref(false)
const observacoes = ref('')

const selectedFile = ref<File | null>(null)
const removeExistingReceipt = ref(false)
const cameraInputRef = ref<HTMLInputElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const saving = ref(false)
const errorMsg = ref<string | null>(null)

const selectedPlan = computed(() => {
  if (!planoId.value) {
    return null
  }
  return props.plans.find((p) => p.id === planoId.value) ?? null
})

const showMarcoField = computed(() => {
  return tipo.value === 'revisao_garantia' || selectedPlan.value?.tipo_regra === 'marco_fixo'
})

function todayIsoLocal(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

watch(
  () => [props.modelValue, props.editingEntry, props.prefill] as const,
  ([open, edit, pre]) => {
    if (!open) {
      return
    }
    errorMsg.value = null
    selectedFile.value = null
    removeExistingReceipt.value = false

    if (edit) {
      planoId.value = edit.plano_id ?? ''
      titulo.value = edit.titulo
      tipo.value = (edit.tipo as MaintenanceEntryType) || 'preventiva'
      categoria.value = (edit.categoria as MaintenanceCategory) || 'revisao'
      dataRealizacao.value = edit.data_realizacao.slice(0, 10)
      odoKmStr.value = String(edit.odo_km)
      marcoKmStr.value = edit.marco_km !== null ? String(edit.marco_km) : ''
      valorStr.value = edit.valor_total ? Number(edit.valor_total).toFixed(2).replace('.', ',') : '0,00'
      oficinaNome.value = edit.oficina_nome ?? ''
      numeroOs.value = edit.numero_os ?? ''
      garantiaCarimbada.value = Boolean(edit.garantia_carimbada)
      observacoes.value = edit.observacoes ?? ''
    } else if (pre) {
      planoId.value = pre.planoId ?? ''
      titulo.value = pre.titulo
      tipo.value = pre.tipo
      categoria.value = pre.categoria
      dataRealizacao.value = pre.dataRealizacao ? pre.dataRealizacao.slice(0, 10) : todayIsoLocal()
      odoKmStr.value =
        pre.odoKm !== undefined && pre.odoKm !== null
          ? String(pre.odoKm)
          : props.currentOdoKm !== null
            ? String(props.currentOdoKm)
            : ''
      marcoKmStr.value = pre.marcoKm !== null ? String(pre.marcoKm) : ''
      valorStr.value = ''
      oficinaNome.value = pre.oficinaNome ?? ''
      numeroOs.value = pre.numeroOs ?? ''
      garantiaCarimbada.value = pre.tipo === 'revisao_garantia'
      observacoes.value = pre.observacoes ?? ''
    } else {
      planoId.value = ''
      titulo.value = ''
      tipo.value = 'preventiva'
      categoria.value = 'revisao'
      dataRealizacao.value = todayIsoLocal()
      odoKmStr.value = props.currentOdoKm !== null ? String(props.currentOdoKm) : ''
      marcoKmStr.value = ''
      valorStr.value = ''
      oficinaNome.value = ''
      numeroOs.value = ''
      garantiaCarimbada.value = false
      observacoes.value = ''
    }
  },
  { immediate: true },
)

function handlePlanChange() {
  const plan = selectedPlan.value
  if (!plan) {
    return
  }
  if (!titulo.value.trim()) {
    titulo.value = plan.nome
  }
  categoria.value = (plan.categoria as MaintenanceCategory) || 'revisao'
  if (plan.tipo_regra === 'marco_fixo') {
    tipo.value = 'revisao_garantia'
    garantiaCarimbada.value = true
  }
}

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    errorMsg.value = 'O comprovante excede o limite de 5 MB.'
    return
  }
  errorMsg.value = null
  selectedFile.value = file
}

async function handleSubmit() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para registrar ou editar manutenções.'
    return
  }

  const trimmedTitle = titulo.value.trim()
  if (!trimmedTitle) {
    errorMsg.value = 'Informe o título ou serviço realizado.'
    return
  }

  const odoParsed = parseOdoKmInput(odoKmStr.value)
  if (odoParsed === null || odoParsed < 0) {
    errorMsg.value = 'Informe um odômetro válido (km).'
    return
  }

  const valorParsed = valorStr.value.trim() ? parsePtBrNumber(valorStr.value) : 0
  if (valorParsed === null || valorParsed < 0) {
    errorMsg.value = 'Informe um valor total válido (ou deixe 0).'
    return
  }

  const marcoParsed = marcoKmStr.value.trim() ? parseOdoKmInput(marcoKmStr.value) : null
  const marcoKm = marcoParsed !== null && marcoParsed >= 0 ? Math.round(marcoParsed) : null

  saving.value = true
  errorMsg.value = null

  try {
    const payload = {
      plano_id: planoId.value || null,
      titulo: trimmedTitle,
      tipo: tipo.value,
      categoria: categoria.value,
      marco_km: marcoKm,
      data_realizacao: dataRealizacao.value || todayIsoLocal(),
      odo_km: Math.round(odoParsed),
      valor_total: Number(valorParsed.toFixed(2)),
      oficina_nome: oficinaNome.value.trim() || null,
      numero_os: numeroOs.value.trim() || null,
      garantia_carimbada: garantiaCarimbada.value,
      observacoes: observacoes.value.trim() || null,
    }

    if (props.editingEntry) {
      await updateMaintenance(
        props.editingEntry,
        payload,
        selectedFile.value,
        removeExistingReceipt.value,
      )
      emit('saved', `Manutenção "${trimmedTitle}" atualizada.`)
    } else {
      await createMaintenance(props.vehicleId, payload, selectedFile.value)
      emit('saved', `Manutenção "${trimmedTitle}" registrada.`)
    }

    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao salvar manutenção.'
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
      aria-label="Registro de manutenção"
    >
      <form
        class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 shadow-2xl my-auto max-h-[88vh] overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <input
          ref="cameraInputRef"
          type="file"
          accept="image/*"
          capture="environment"
          class="hidden"
          @change="handleFileSelect"
        />
        <input
          ref="fileInputRef"
          type="file"
          accept="image/*,application/pdf,.pdf"
          class="hidden"
          @change="handleFileSelect"
        />

        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 class="text-lg font-extrabold text-slate-50">
            {{ editingEntry ? 'Editar Manutenção' : 'Registrar Manutenção' }}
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

        <div v-if="plans.length > 0" class="space-y-1">
          <label for="maint-plan" class="block text-xs font-semibold text-slate-300">
            Vincular a item do plano (opcional)
          </label>
          <select
            id="maint-plan"
            v-model="planoId"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
            @change="handlePlanChange"
          >
            <option value="">Serviço avulso (sem regra vinculada)</option>
            <option v-for="p in plans" :key="p.id" :value="p.id">
              {{ p.nome }}
            </option>
          </select>
        </div>

        <div class="space-y-1">
          <label for="maint-title" class="block text-xs font-semibold text-slate-300">
            Serviço / Revisão *
          </label>
          <input
            id="maint-title"
            v-model="titulo"
            type="text"
            required
            placeholder="Ex.: Revisão 5.000 km / Troca de óleo"
            class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label for="maint-type" class="block text-xs font-semibold text-slate-300">Tipo</label>
            <select
              id="maint-type"
              v-model="tipo"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option v-for="opt in MAINTENANCE_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label for="maint-cat" class="block text-xs font-semibold text-slate-300">Categoria</label>
            <select
              id="maint-cat"
              v-model="categoria"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option v-for="opt in MAINTENANCE_CATEGORY_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label for="maint-date" class="block text-xs font-semibold text-slate-300">
              Data *
            </label>
            <input
              id="maint-date"
              v-model="dataRealizacao"
              type="date"
              required
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>

          <div class="space-y-1">
            <label for="maint-odo" class="block text-xs font-semibold text-slate-300">
              Odômetro (km) *
            </label>
            <input
              id="maint-odo"
              v-model="odoKmStr"
              type="text"
              inputmode="numeric"
              required
              placeholder="Ex.: 4391"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 tabular-nums"
            />
          </div>
        </div>

        <div class="grid gap-2.5" :class="showMarcoField ? 'grid-cols-2' : 'grid-cols-1'">
          <div v-if="showMarcoField" class="space-y-1">
            <label for="maint-marco" class="block text-xs font-semibold text-slate-300">
              Marco garantia (km)
            </label>
            <input
              id="maint-marco"
              v-model="marcoKmStr"
              type="text"
              inputmode="numeric"
              placeholder="Ex.: 5000"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 tabular-nums"
            />
          </div>

          <div class="space-y-1">
            <label for="maint-valor" class="block text-xs font-semibold text-slate-300">
              Valor total (R$)
            </label>
            <input
              id="maint-valor"
              v-model="valorStr"
              type="text"
              inputmode="decimal"
              placeholder="0,00"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 tabular-nums"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label for="maint-shop" class="block text-xs font-semibold text-slate-300">
              Oficina / Concessionária
            </label>
            <input
              id="maint-shop"
              v-model="oficinaNome"
              type="text"
              placeholder="Ex.: Virage CFMOTO"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            />
          </div>

          <div class="space-y-1">
            <label for="maint-os" class="block text-xs font-semibold text-slate-300">
              Nº da O.S. (opcional)
            </label>
            <input
              id="maint-os"
              v-model="numeroOs"
              type="text"
              maxlength="40"
              placeholder="Ex.: 226"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
            />
          </div>
        </div>

        <label class="flex items-center gap-2.5 min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="garantiaCarimbada"
            type="checkbox"
            class="w-4 h-4 accent-emerald-400 rounded"
          />
          <span class="text-xs font-semibold text-slate-200">
            Garantia carimbada / Ordem de Serviço assinada
          </span>
        </label>

        <div class="space-y-1">
          <label for="maint-obs" class="block text-xs font-semibold text-slate-300">
            Peças e observações
          </label>
          <textarea
            id="maint-obs"
            v-model="observacoes"
            rows="2"
            placeholder="Ex.: Óleo 10W-40 JASO MA2 (2,4 L), filtro original..."
            class="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 resize-y"
          />
        </div>

        <!-- Comprovante (foto ou PDF) -->
        <div class="space-y-1.5">
          <span class="block text-xs font-semibold text-slate-300">
            Nota fiscal / OS / Comprovante (opcional)
          </span>

          <div
            v-if="selectedFile"
            class="rounded-xl bg-cyan-500/10 border border-cyan-400/40 px-3 py-2 flex items-center justify-between gap-2"
          >
            <span class="text-xs text-cyan-200 truncate flex items-center gap-1.5">
              <FileText class="w-4 h-4 shrink-0" />
              {{ selectedFile.name }}
            </span>
            <button
              type="button"
              class="text-slate-400 hover:text-red-300 p-1"
              @click="selectedFile = null"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>

          <div
            v-else-if="editingEntry?.comprovante_url && !removeExistingReceipt"
            class="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 flex items-center justify-between gap-2"
          >
            <span class="text-xs text-emerald-300 flex items-center gap-1.5">
              <FileText class="w-4 h-4" />
              Comprovante já anexado
            </span>
            <button
              type="button"
              class="text-xs text-red-300 font-bold"
              @click="removeExistingReceipt = true"
            >
              Remover
            </button>
          </div>

          <div v-else class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="min-h-10 rounded-xl bg-slate-950 border border-dashed border-slate-700 text-xs font-semibold text-cyan-300 flex items-center justify-center gap-1.5"
              @click="cameraInputRef?.click()"
            >
              <Camera class="w-3.5 h-3.5" />
              Foto OS/NF
            </button>
            <button
              type="button"
              class="min-h-10 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
              @click="fileInputRef?.click()"
            >
              <Upload class="w-3.5 h-3.5 text-cyan-400" />
              Galeria / PDF
            </button>
          </div>
        </div>

        <button
          type="submit"
          :disabled="saving || !isOnline"
          class="w-full min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
          {{ saving ? 'Salvando...' : editingEntry ? 'Salvar Alterações' : 'Registrar Manutenção' }}
        </button>
      </form>
    </div>
  </Teleport>
</template>

