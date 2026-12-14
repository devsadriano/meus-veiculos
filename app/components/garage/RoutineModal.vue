<script setup lang="ts">
import { AlertTriangle, Info, LoaderCircle, Sparkles, X } from 'lucide-vue-next'
import {
  evaluateRoutineIntervalAdvisory,
  type VehicleRoutineRecord,
} from '~/utils/routineAlerts'

const props = defineProps<{
  modelValue: boolean
  vehicleId: string
  editingRoutine: VehicleRoutineRecord | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [message: string]
}>()

const { createRoutine, updateRoutine } = useVehicleRoutines()

const titulo = ref('')
const descricao = ref('')
const intervaloDias = ref(15)
const intervaloRecomendadoDias = ref<number | null>(15)
const dicaRecomendacao = ref<string | null>(null)
const ultimaVerificacaoEm = ref('')
const notificarPush = ref(true)
const ativo = ref(true)

const saving = ref(false)
const errorMsg = ref<string | null>(null)

function getTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

watch(
  () => [props.modelValue, props.editingRoutine] as const,
  ([open, routine]) => {
    if (!open) {
      return
    }
    errorMsg.value = null
    if (routine) {
      titulo.value = routine.titulo
      descricao.value = routine.descricao ?? ''
      intervaloDias.value = routine.intervalo_dias
      intervaloRecomendadoDias.value = routine.intervalo_recomendado_dias
      dicaRecomendacao.value = routine.dica_recomendacao
      ultimaVerificacaoEm.value = routine.ultima_verificacao_em
      notificarPush.value = Boolean(routine.notificar_push)
      ativo.value = Boolean(routine.ativo)
    } else {
      titulo.value = ''
      descricao.value = ''
      intervaloDias.value = 15
      intervaloRecomendadoDias.value = null
      dicaRecomendacao.value = null
      ultimaVerificacaoEm.value = getTodayIso()
      notificarPush.value = true
      ativo.value = true
    }
  },
  { immediate: true },
)

const intervalAdvisory = computed(() =>
  evaluateRoutineIntervalAdvisory(intervaloDias.value, intervaloRecomendadoDias.value),
)

function applyRecommendedDays() {
  if (intervaloRecomendadoDias.value) {
    intervaloDias.value = intervaloRecomendadoDias.value
  }
}

async function handleSubmit() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para salvar rotinas.'
    return
  }

  const trimmedTitle = titulo.value.trim()
  if (!trimmedTitle) {
    errorMsg.value = 'Informe o nome da rotina.'
    return
  }

  const days = Math.round(Number(intervaloDias.value))
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    errorMsg.value = 'Informe um intervalo entre 1 e 365 dias.'
    return
  }

  saving.value = true
  errorMsg.value = null
  try {
    const payload = {
      titulo: trimmedTitle,
      descricao: descricao.value.trim() || null,
      intervalo_dias: days,
      intervalo_recomendado_dias: intervaloRecomendadoDias.value,
      dica_recomendacao: dicaRecomendacao.value,
      ultima_verificacao_em: ultimaVerificacaoEm.value || getTodayIso(),
      notificar_push: notificarPush.value,
      ativo: ativo.value,
    }

    if (props.editingRoutine) {
      await updateRoutine(props.editingRoutine.id, props.vehicleId, payload)
      emit('saved', `Rotina "${trimmedTitle}" atualizada (${days} dias).`)
    } else {
      await createRoutine(props.vehicleId, payload)
      emit('saved', `Rotina "${trimmedTitle}" criada (${days} dias).`)
    }

    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao salvar rotina.'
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
      aria-label="Configurar rotina periódica"
    >
      <form
        class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 shadow-2xl my-auto max-h-[88vh] overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 class="text-lg font-extrabold text-slate-50">
            {{ editingRoutine ? 'Personalizar Rotina' : 'Nova Rotina Periódica' }}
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
          <label for="routine-titulo" class="block text-xs font-semibold text-slate-300">
            O que verificar *
          </label>
          <input
            id="routine-titulo"
            v-model="titulo"
            type="text"
            required
            placeholder="Ex.: Calibrar Pneus / Lubrificar Corrente"
            class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50"
          />
        </div>

        <div class="space-y-1">
          <label for="routine-desc" class="block text-xs font-semibold text-slate-300">
            Observações / Detalhes
          </label>
          <textarea
            id="routine-desc"
            v-model="descricao"
            rows="2"
            placeholder="Ex.: Conferir pressão a frio ou nível no reservatório"
            class="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 resize-y"
          />
        </div>

        <!-- Intervalo personalizável + recomendação -->
        <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <label for="routine-days" class="text-xs font-bold text-slate-200">
              Repetir alerta a cada (dias) *
            </label>
            <button
              v-if="intervaloRecomendadoDias && intervaloDias !== intervaloRecomendadoDias"
              type="button"
              class="text-[11px] font-bold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
              @click="applyRecommendedDays"
            >
              <Sparkles class="w-3 h-3" />
              Usar recomendado ({{ intervaloRecomendadoDias }}d)
            </button>
          </div>

          <input
            id="routine-days"
            v-model.number="intervaloDias"
            type="number"
            min="1"
            max="365"
            required
            class="w-full min-h-11 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm font-bold text-slate-50 tabular-nums"
          />

          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="preset in [7, 15, 20, 30, 60]"
              :key="preset"
              type="button"
              class="min-h-8 px-2.5 rounded-lg border text-xs font-bold tabular-nums transition"
              :class="
                intervaloDias === preset
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              "
              @click="intervaloDias = preset"
            >
              {{ preset }}d
            </button>
          </div>

          <div
            v-if="dicaRecomendacao || intervaloRecomendadoDias"
            class="rounded-xl bg-cyan-500/10 border border-cyan-500/30 p-2.5 flex items-start gap-2 text-[11px] text-cyan-200 leading-relaxed"
          >
            <Info class="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
            <span>
              {{
                dicaRecomendacao ||
                  `Intervalo recomendado: a cada ${intervaloRecomendadoDias} dias.`
              }}
            </span>
          </div>

          <div
            v-if="intervalAdvisory.level === 'acima' && intervalAdvisory.message"
            class="rounded-xl bg-amber-500/15 border border-amber-500/40 p-2.5 flex items-start gap-2 text-[11px] text-amber-200 leading-relaxed"
          >
            <AlertTriangle class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{{ intervalAdvisory.message }}</span>
          </div>
        </div>

        <div class="space-y-1">
          <label for="routine-last-check" class="block text-xs font-semibold text-slate-300">
            Última verificação realizada em
          </label>
          <input
            id="routine-last-check"
            v-model="ultimaVerificacaoEm"
            type="date"
            required
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
          />
        </div>

        <label class="flex items-center gap-2.5 min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="notificarPush"
            type="checkbox"
            class="w-4 h-4 accent-cyan-400 rounded"
          />
          <span class="text-xs font-semibold text-slate-200">
            Enviar alerta Push quando vencer
          </span>
        </label>

        <label class="flex items-center gap-2.5 min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="ativo"
            type="checkbox"
            class="w-4 h-4 accent-cyan-400 rounded"
          />
          <span class="text-xs font-semibold text-slate-200">
            Monitorar esta rotina nos alertas
          </span>
        </label>

        <button
          type="submit"
          :disabled="saving || !isOnline"
          class="w-full min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
          {{ saving ? 'Salvando...' : editingRoutine ? 'Salvar Rotina' : 'Criar Rotina' }}
        </button>
      </form>
    </div>
  </Teleport>
</template>

