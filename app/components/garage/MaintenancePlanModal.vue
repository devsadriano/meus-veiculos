<script setup lang="ts">
import { AlertTriangle, LoaderCircle, X } from 'lucide-vue-next'
import {
  MAINTENANCE_CATEGORY_OPTIONS,
  type MaintenanceCategory,
  type MaintenancePlanRecord,
  type MaintenanceRuleType,
} from '~/utils/maintenanceCalculations'

const props = defineProps<{
  modelValue: boolean
  vehicleId: string
  editingPlan: MaintenancePlanRecord | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [message: string]
}>()

const { createPlan, updatePlan } = useMaintenance()

const nome = ref('')
const categoria = ref<MaintenanceCategory>('revisao')
const tipoRegra = ref<MaintenanceRuleType>('odometro_real')
const primeiroMarcoKmStr = ref('')
const intervaloKmStr = ref('')
const toleranciaPrimeiroKmStr = ref('100')
const toleranciaKmStr = ref('500')
const primeiroPrazoMesesStr = ref('')
const toleranciaPrimeiroDiasStr = ref('9')
const intervaloMesesStr = ref('')
const toleranciaDiasStr = ref('18')
const severoReduzMetade = ref(true)
const especificacao = ref('')
const ativo = ref(true)

const saving = ref(false)
const errorMsg = ref<string | null>(null)

function parseOptionalInt(raw: string): number | null {
  const cleaned = raw.trim()
  if (!cleaned) {
    return null
  }
  const n = Number.parseInt(cleaned, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}

watch(
  () => [props.modelValue, props.editingPlan] as const,
  ([open, plan]) => {
    if (!open) {
      return
    }
    errorMsg.value = null
    if (plan) {
      nome.value = plan.nome
      categoria.value = (plan.categoria as MaintenanceCategory) || 'revisao'
      tipoRegra.value = (plan.tipo_regra as MaintenanceRuleType) || 'odometro_real'
      primeiroMarcoKmStr.value = plan.primeiro_marco_km !== null ? String(plan.primeiro_marco_km) : ''
      intervaloKmStr.value = plan.intervalo_km !== null ? String(plan.intervalo_km) : ''
      toleranciaPrimeiroKmStr.value = String(plan.tolerancia_primeiro_km ?? 100)
      toleranciaKmStr.value = String(plan.tolerancia_km ?? 500)
      primeiroPrazoMesesStr.value =
        plan.primeiro_prazo_meses !== null ? String(plan.primeiro_prazo_meses) : ''
      toleranciaPrimeiroDiasStr.value = String(plan.tolerancia_primeiro_dias ?? 9)
      intervaloMesesStr.value = plan.intervalo_meses !== null ? String(plan.intervalo_meses) : ''
      toleranciaDiasStr.value = String(plan.tolerancia_dias ?? 18)
      severoReduzMetade.value = Boolean(plan.severo_reduz_metade)
      especificacao.value = plan.especificacao ?? ''
      ativo.value = Boolean(plan.ativo)
    } else {
      nome.value = ''
      categoria.value = 'motor'
      tipoRegra.value = 'odometro_real'
      primeiroMarcoKmStr.value = ''
      intervaloKmStr.value = '5000'
      toleranciaPrimeiroKmStr.value = '100'
      toleranciaKmStr.value = '500'
      primeiroPrazoMesesStr.value = ''
      toleranciaPrimeiroDiasStr.value = '9'
      intervaloMesesStr.value = '6'
      toleranciaDiasStr.value = '18'
      severoReduzMetade.value = true
      especificacao.value = ''
      ativo.value = true
    }
  },
  { immediate: true },
)

async function handleSubmit() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para salvar regras do plano.'
    return
  }

  const trimmedName = nome.value.trim()
  if (!trimmedName) {
    errorMsg.value = 'Informe o nome do item ou revisão.'
    return
  }

  const intervaloKm = parseOptionalInt(intervaloKmStr.value)
  const intervaloMeses = parseOptionalInt(intervaloMesesStr.value)
  const primeiroMarcoKm = parseOptionalInt(primeiroMarcoKmStr.value)
  const primeiroPrazoMeses = parseOptionalInt(primeiroPrazoMesesStr.value)

  if (!intervaloKm && !intervaloMeses && !primeiroMarcoKm && !primeiroPrazoMeses) {
    errorMsg.value = 'Informe ao menos um intervalo em km ou em meses.'
    return
  }

  saving.value = true
  errorMsg.value = null

  try {
    const payload = {
      nome: trimmedName,
      categoria: categoria.value,
      tipo_regra: tipoRegra.value,
      primeiro_marco_km: tipoRegra.value === 'marco_fixo' ? primeiroMarcoKm : null,
      intervalo_km: intervaloKm && intervaloKm > 0 ? intervaloKm : null,
      tolerancia_primeiro_km: parseOptionalInt(toleranciaPrimeiroKmStr.value) ?? 100,
      tolerancia_km: parseOptionalInt(toleranciaKmStr.value) ?? 500,
      primeiro_prazo_meses: tipoRegra.value === 'marco_fixo' ? primeiroPrazoMeses : null,
      tolerancia_primeiro_dias: parseOptionalInt(toleranciaPrimeiroDiasStr.value) ?? 9,
      intervalo_meses: intervaloMeses && intervaloMeses > 0 ? intervaloMeses : null,
      tolerancia_dias: parseOptionalInt(toleranciaDiasStr.value) ?? 18,
      severo_reduz_metade: tipoRegra.value === 'odometro_real' ? severoReduzMetade.value : false,
      especificacao: especificacao.value.trim() || null,
      ativo: ativo.value,
    }

    if (props.editingPlan) {
      await updatePlan(props.editingPlan.id, props.vehicleId, payload)
      emit('saved', `Regra "${trimmedName}" atualizada.`)
    } else {
      await createPlan(props.vehicleId, payload)
      emit('saved', `Regra "${trimmedName}" adicionada ao plano.`)
    }

    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao salvar regra de manutenção.'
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
      aria-label="Configurar regra de manutenção"
    >
      <form
        class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 shadow-2xl my-auto max-h-[88vh] overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 class="text-lg font-extrabold text-slate-50">
            {{ editingPlan ? 'Editar Regra do Plano' : 'Nova Regra de Manutenção' }}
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

        <div class="space-y-1">
          <label for="plan-nome" class="block text-xs font-semibold text-slate-300">
            Nome do item / revisão *
          </label>
          <input
            id="plan-nome"
            v-model="nome"
            type="text"
            required
            placeholder="Ex.: Óleo do Motor / Revisão Garantia"
            class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1">
            <label for="plan-cat" class="block text-xs font-semibold text-slate-300">Categoria</label>
            <select
              id="plan-cat"
              v-model="categoria"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option v-for="opt in MAINTENANCE_CATEGORY_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label for="plan-rule" class="block text-xs font-semibold text-slate-300">Tipo de regra</label>
            <select
              id="plan-rule"
              v-model="tipoRegra"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option value="odometro_real">Odômetro real (desgaste)</option>
              <option value="marco_fixo">Marco fixo (garantia)</option>
            </select>
          </div>
        </div>

        <!-- Campos específicos para Marco Fixo de Garantia -->
        <div
          v-if="tipoRegra === 'marco_fixo'"
          class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2.5"
        >
          <p class="text-[11px] text-cyan-300 font-bold">
            Marcos fixos de garantia (ex.: 1.000 km ±100, depois a cada 5.000 km ±500 ou 6 meses ±18d)
          </p>

          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">1º marco (km)</label>
              <input
                v-model="primeiroMarcoKmStr"
                type="number"
                min="0"
                placeholder="1000"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Margem 1º marco (±km)</label>
              <input
                v-model="toleranciaPrimeiroKmStr"
                type="number"
                min="0"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">1º prazo (meses)</label>
              <input
                v-model="primeiroPrazoMesesStr"
                type="number"
                min="0"
                placeholder="3"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Margem 1º prazo (±dias)</label>
              <input
                v-model="toleranciaPrimeiroDiasStr"
                type="number"
                min="0"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Intervalo seguinte (km)</label>
              <input
                v-model="intervaloKmStr"
                type="number"
                min="0"
                placeholder="5000"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Margem seguinte (±km)</label>
              <input
                v-model="toleranciaKmStr"
                type="number"
                min="0"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Intervalo (meses)</label>
              <input
                v-model="intervaloMesesStr"
                type="number"
                min="0"
                placeholder="6"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Margem prazo (±dias)</label>
              <input
                v-model="toleranciaDiasStr"
                type="number"
                min="0"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>
        </div>

        <!-- Campos específicos para Desgaste por Odômetro Real -->
        <div
          v-else
          class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2.5"
        >
          <p class="text-[11px] text-cyan-300 font-bold">
            Calculado como: odômetro da última troca + intervalo
          </p>

          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">A cada (km)</label>
              <input
                v-model="intervaloKmStr"
                type="number"
                min="0"
                placeholder="5000"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Ou a cada (meses)</label>
              <input
                v-model="intervaloMesesStr"
                type="number"
                min="0"
                placeholder="6"
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <label class="flex items-center gap-2.5 min-h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
            <input
              v-model="severoReduzMetade"
              type="checkbox"
              class="w-4 h-4 accent-amber-400 rounded"
            />
            <span class="text-xs font-semibold text-amber-200">
              Reduzir intervalo em 50% no Modo Uso Severo (▲)
            </span>
          </label>
        </div>

        <div class="space-y-1">
          <label for="plan-spec" class="block text-xs font-semibold text-slate-300">
            Especificação técnica / Peça
          </label>
          <textarea
            id="plan-spec"
            v-model="especificacao"
            rows="2"
            placeholder="Ex.: SAE 10W-40 JASO MA2 (2,4 L) / Vela CR8EI"
            class="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 resize-y"
          />
        </div>

        <label class="flex items-center gap-2.5 min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="ativo"
            type="checkbox"
            class="w-4 h-4 accent-cyan-400 rounded"
          />
          <span class="text-xs font-semibold text-slate-200">
            Monitorar esta regra nos alertas
          </span>
        </label>

        <button
          type="submit"
          :disabled="saving || !isOnline"
          class="w-full min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
          {{ saving ? 'Salvando...' : editingPlan ? 'Salvar Regra' : 'Adicionar Regra' }}
        </button>
      </form>
    </div>
  </Teleport>
</template>

