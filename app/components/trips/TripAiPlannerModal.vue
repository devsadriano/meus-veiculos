<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  FileText,
  LoaderCircle,
  Lock,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import type { Tables } from '~/types/database.types'
import {
  AI_TRIP_HELP_LEVEL_OPTIONS,
  type AiTripAnchorInput,
  type AiTripHelpLevel,
  type AiTripPlanResult,
  type AiTripStopPlan,
} from '~/utils/tripAiPlan'
import {
  TRIP_STOP_BINDING_OPTIONS,
  isProtectedStopBinding,
  resolveStopBinding,
  type TripStopBinding,
} from '~/utils/tripDynamics'
import type { AiTripChecklistPlan } from '~/utils/tripAiPlan'
import {
  TRIP_CHECKLIST_CATEGORY_OPTIONS,
  TRIP_STOP_TYPE_OPTIONS,
  getChecklistCategoryLabel,
  type TripRecord,
} from '~/utils/tripHelpers'

const props = defineProps<{
  modelValue: boolean
  vehicle: Tables<'veiculos'>
  mediaKmPorL: number | null
  safeAutonomyKm: number | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  created: [trip: TripRecord]
}>()

const { createTrip } = useTrips()

const MAX_PROMPT_LENGTH = 12_000
const MAX_PDF_BYTES = 3 * 1024 * 1024

const QUICK_CHIPS = [
  'Rotas cênicas / curvas',
  'Evitar rodar à noite',
  'Paradas de descanso e café',
  'Bate-volta no mesmo dia',
] as const

const STYLE_OPTIONS = [
  { value: 'Equilibrado', label: 'Equilibrado' },
  { value: 'Turismo / Cênico', label: 'Turismo / Cênico' },
  { value: 'Rápido / Direto', label: 'Rápido / Direto' },
  { value: 'Aventura', label: 'Aventura' },
] as const

const step = ref<'prompt' | 'review'>('prompt')
const promptText = ref('')
const anchorDrafts = ref<
  Array<{
    local: string
    tipo_vinculo: 'pernoite' | 'compromisso' | 'obrigatorio'
    dia_numero: number | null
    horario_limite: string
  }>
>([])
const dataPrevistaInicioInput = ref('')
const diasSelect = ref<number | null>(null)
const estiloSelect = ref<string>('Equilibrado')
const helpLevel = ref<AiTripHelpLevel>('medio')
const userPickedHelpLevel = ref(false)
const pdfInputRef = ref<HTMLInputElement | null>(null)
const pdfFileName = ref<string | null>(null)
const pdfFileSizeBytes = ref<number>(0)
const pdfBase64 = ref<string | null>(null)
const generating = ref(false)
const saving = ref(false)
const errorMsg = ref<string | null>(null)

// Campos editáveis da etapa de revisão
const draftTitulo = ref('')
const draftOrigem = ref('')
const draftDestino = ref('')
const draftDataPrevistaInicio = ref('')
const draftDataPrevistaFim = ref('')
const draftKmEstimadoStr = ref('')
const draftObservacoes = ref('')
const draftStops = ref<AiTripStopPlan[]>([])
const draftChecklist = ref<AiTripChecklistPlan[]>([])
const includeAiChecklist = ref(true)

const activeHelpOption = computed(() => {
  return (
    AI_TRIP_HELP_LEVEL_OPTIONS.find((opt) => opt.value === helpLevel.value) ??
    AI_TRIP_HELP_LEVEL_OPTIONS[1]!
  )
})

const canGenerate = computed(() => {
  const hasAnchors = anchorDrafts.value.some((a) => a.local.trim().length >= 3)
  return (
    props.isOnline &&
    !generating.value &&
    (Boolean(pdfBase64.value) || promptText.value.trim().length >= 8 || hasAnchors)
  )
})

const draftProtectedCount = computed(() => {
  return draftStops.value.filter((s) =>
    isProtectedStopBinding(
      resolveStopBinding({
        tipo: s.tipo,
        tipo_vinculo: s.tipo_vinculo,
        compromisso_ate: s.compromisso_ate,
      }),
    ),
  ).length
})

function addAnchorDraft() {
  anchorDrafts.value.push({
    local: '',
    tipo_vinculo: 'obrigatorio',
    dia_numero: null,
    horario_limite: '',
  })
}

function removeAnchorDraft(idx: number) {
  anchorDrafts.value.splice(idx, 1)
}

function isDraftStopProtected(stop: AiTripStopPlan): boolean {
  return isProtectedStopBinding(
    resolveStopBinding({
      tipo: stop.tipo,
      tipo_vinculo: stop.tipo_vinculo,
      compromisso_ate: stop.compromisso_ate,
    }),
  )
}

function onStopBindingChange(stop: AiTripStopPlan, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  stop.tipo_vinculo = value ? (value as TripStopBinding) : null
}

const formattedPdfSize = computed(() => {
  const bytes = pdfFileSizeBytes.value
  if (bytes <= 0) {
    return ''
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
})

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      step.value = 'prompt'
      errorMsg.value = null
      generating.value = false
      saving.value = false
    }
  },
)

function closeModal() {
  if (generating.value || saving.value) {
    return
  }
  emit('update:modelValue', false)
}

function selectHelpLevel(level: AiTripHelpLevel) {
  helpLevel.value = level
  userPickedHelpLevel.value = true
}

function clearPdf() {
  pdfFileName.value = null
  pdfFileSizeBytes.value = 0
  pdfBase64.value = null
  if (pdfInputRef.value) {
    pdfInputRef.value.value = ''
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Não foi possível ler o arquivo PDF.'))
      }
    }
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo PDF selecionado.'))
    reader.readAsDataURL(file)
  })
}

async function handlePdfSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }

  errorMsg.value = null
  const isPdfMime = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdfMime) {
    errorMsg.value = 'Selecione um arquivo no formato PDF (.pdf).'
    return
  }

  if (file.size > MAX_PDF_BYTES) {
    errorMsg.value = 'O PDF excede o limite de 3 MB.'
    return
  }

  try {
    const dataUrl = await readFileAsDataUrl(file)
    pdfBase64.value = dataUrl
    pdfFileName.value = file.name
    pdfFileSizeBytes.value = file.size

    if (!userPickedHelpLevel.value) {
      helpLevel.value = 'basico'
    }
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao carregar o PDF.'
  }
}

function appendChip(chip: string) {
  const current = promptText.value.trim()
  if (current.toLowerCase().includes(chip.toLowerCase())) {
    return
  }
  const addition = current ? `${current}\n• ${chip}` : chip
  promptText.value = addition.slice(0, MAX_PROMPT_LENGTH)
}

function extractFetchError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const obj = err as {
      data?: { message?: string }
      statusMessage?: string
      message?: string
    }
    if (obj.data?.message) {
      return obj.data.message
    }
    if (obj.message && !obj.message.includes('fetch failed')) {
      return obj.message
    }
  }
  return fallback
}

async function handleGeneratePlan() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para gerar o roteiro com IA.'
    return
  }
  const anchorsPayload: AiTripAnchorInput[] = anchorDrafts.value
    .filter((a) => a.local.trim().length > 0)
    .map((a) => ({
      local: a.local.trim(),
      tipo_vinculo: a.tipo_vinculo,
      dia_numero: a.dia_numero,
      horario_limite: a.horario_limite.trim() || null,
    }))
  if (!pdfBase64.value && promptText.value.trim().length < 8 && anchorsPayload.length === 0) {
    errorMsg.value =
      'Anexe um PDF, informe pontos obrigatórios ou descreva origem, destino e especificações (mín. 8 caracteres).'
    return
  }

  generating.value = true
  errorMsg.value = null

  try {
    const plan = await $fetch<AiTripPlanResult>('/api/planejar-viagem', {
      method: 'POST',
      body: {
        prompt: promptText.value.trim(),
        anchors: anchorsPayload,
        dias: diasSelect.value,
        estilo: estiloSelect.value,
        helpLevel: helpLevel.value,
        dataPrevistaInicio: dataPrevistaInicioInput.value.trim() || null,
        pdfBase64: pdfBase64.value,
        pdfFileName: pdfFileName.value,
        vehicleContext: {
          apelido: props.vehicle.apelido,
          marca: props.vehicle.marca,
          modelo: props.vehicle.modelo,
          tipo: props.vehicle.tipo,
          capacidadeTanqueLitros: Number(props.vehicle.capacidade_tanque_litros),
          reservaLitros:
            props.vehicle.reserva_litros !== null ? Number(props.vehicle.reserva_litros) : null,
          combustiveisAceitos: props.vehicle.combustiveis_aceitos ?? [],
          mediaKmPorL: props.mediaKmPorL,
          autonomiaSeguraKm: props.safeAutonomyKm ? Math.round(props.safeAutonomyKm) : null,
        },
      },
    })

    draftTitulo.value = plan.titulo
    draftOrigem.value = plan.origem ?? ''
    draftDestino.value = plan.destino ?? ''
    draftDataPrevistaInicio.value = plan.data_prevista_inicio ?? dataPrevistaInicioInput.value.trim()
    draftDataPrevistaFim.value = plan.data_prevista_fim ?? ''
    draftKmEstimadoStr.value = plan.km_estimado !== null ? String(plan.km_estimado) : ''
    draftObservacoes.value = plan.observacoes ?? ''
    draftStops.value = plan.paradas.map((s) => ({ ...s }))
    draftChecklist.value = plan.checklist.map((c) => ({ ...c }))
    includeAiChecklist.value = plan.checklist.length > 0
    step.value = 'review'
  } catch (err) {
    errorMsg.value = extractFetchError(
      err,
      'Não foi possível gerar a rota com IA agora. Tente novamente.',
    )
  } finally {
    generating.value = false
  }
}

function addDraftStop() {
  const lastDay =
    draftStops.value.length > 0
      ? draftStops.value[draftStops.value.length - 1]!.dia_numero
      : 1
  draftStops.value.push({
    dia_numero: lastDay,
    titulo: '',
    tipo: 'parada',
    data_prevista: null,
    horario_previsto: null,
    km_previsto: null,
    local_busca: null,
    observacoes: null,
    tipo_vinculo: null,
    tempo_parada_min: null,
    janela_fecha: null,
    compromisso_ate: null,
    perfil_terreno: null,
  })
}

function removeDraftStop(idx: number) {
  draftStops.value.splice(idx, 1)
}

function removeChecklistItem(idx: number) {
  draftChecklist.value.splice(idx, 1)
}

async function handleSaveGeneratedTrip() {
  if (!draftTitulo.value.trim()) {
    errorMsg.value = 'Informe um título para a viagem antes de salvar.'
    return
  }

  saving.value = true
  errorMsg.value = null

  try {
    const kmNum = Number(draftKmEstimadoStr.value.replace(/[^\d]/g, ''))
    const kmEstimado =
      draftKmEstimadoStr.value.trim() && Number.isFinite(kmNum) && kmNum >= 0 ? kmNum : null

    const validStops = draftStops.value
      .filter((s) => s.titulo.trim().length > 0)
      .map((s) => ({
        titulo: s.titulo.trim(),
        tipo: s.tipo,
        diaNumero: s.dia_numero >= 1 ? s.dia_numero : 1,
        dataPrevista: s.data_prevista?.trim() || null,
        horarioPrevisto: s.horario_previsto?.trim() || null,
        kmPrevisto: s.km_previsto !== null && Number.isFinite(s.km_previsto) ? s.km_previsto : null,
        localBusca: s.local_busca?.trim() || null,
        observacoes: s.observacoes?.trim() || null,
        tipoVinculo: s.tipo_vinculo ?? null,
        tempoParadaMin:
          s.tempo_parada_min !== null && Number.isFinite(s.tempo_parada_min)
            ? s.tempo_parada_min
            : null,
        janelaFecha: s.janela_fecha?.trim() || null,
        compromissoAte: s.compromisso_ate?.trim() || null,
        perfilTerreno: s.perfil_terreno ?? null,
      }))

    const customChecklist = includeAiChecklist.value
      ? draftChecklist.value.filter((c) => c.titulo.trim().length > 0)
      : undefined

    const created = await createTrip({
      veiculoId: props.vehicle.id,
      vehicleType: props.vehicle.tipo,
      titulo: draftTitulo.value.trim(),
      origem: draftOrigem.value.trim() || null,
      destino: draftDestino.value.trim() || null,
      dataPrevistaInicio: draftDataPrevistaInicio.value.trim() || null,
      dataPrevistaFim: draftDataPrevistaFim.value.trim() || null,
      kmEstimado,
      observacoes: draftObservacoes.value.trim() || null,
      includeDefaultChecklist:
        includeAiChecklist.value && (!customChecklist || customChecklist.length === 0),
      initialStops: validStops,
      replaceAutoEndpoints: validStops.length > 0,
      customChecklist,
    })

    promptText.value = ''
    anchorDrafts.value = []
    dataPrevistaInicioInput.value = ''
    clearPdf()
    helpLevel.value = 'medio'
    userPickedHelpLevel.value = false

    emit('created', created)
    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = extractFetchError(err, 'Erro ao salvar viagem gerada pela IA.')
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
      aria-label="Criar rota com IA"
    >
      <div class="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl my-auto">
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <div class="flex items-center gap-2">
            <span class="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center">
              <Sparkles class="w-4 h-4 text-amber-300" />
            </span>
            <div>
              <h2 class="text-base font-extrabold text-slate-50">
                {{ step === 'prompt' ? 'Criar rota com IA' : 'Revisar roteiro gerado' }}
              </h2>
              <p class="text-[11px] text-slate-400">
                {{
                  step === 'prompt'
                    ? 'Cole seu roteiro ou anexe um PDF e escolha o nível da IA'
                    : 'Ajuste o que quiser antes de salvar'
                }}
              </p>
            </div>
          </div>
          <button
            type="button"
            :disabled="generating || saving"
            class="min-h-10 min-w-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-45"
            aria-label="Fechar planejador IA"
            @click="closeModal"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div
          v-if="errorMsg"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
          role="alert"
        >
          <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
          <span>{{ errorMsg }}</span>
        </div>

        <!-- ETAPA 1: ESPECIFICAÇÕES DA ROTA -->
        <div v-if="step === 'prompt'" class="space-y-3.5 max-h-[75vh] overflow-y-auto pr-0.5">
          <input
            ref="pdfInputRef"
            type="file"
            accept="application/pdf,.pdf"
            class="hidden"
            @change="handlePdfSelect"
          />

          <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300 space-y-1">
            <p class="font-bold text-cyan-300 flex items-center gap-1.5">
              <MapPin class="w-3.5 h-3.5 shrink-0" />
              Veículo ativo: {{ vehicle.apelido }}
            </p>
            <p class="text-[11px] text-slate-400 leading-relaxed">
              Tanque {{ Number(vehicle.capacidade_tanque_litros).toLocaleString('pt-BR') }} L
              <span v-if="vehicle.reserva_litros !== null">
                (reserva {{ Number(vehicle.reserva_litros).toLocaleString('pt-BR') }} L)
              </span>
              <span v-if="safeAutonomyKm">
                · Autonomia segura ~{{ Math.round(safeAutonomyKm) }} km.
              </span>
            </p>
          </div>

          <!-- Upload opcional de PDF -->
          <div class="space-y-1.5">
            <span class="block text-xs font-semibold text-slate-300">
              Importar plano em PDF (opcional)
            </span>

            <button
              v-if="!pdfFileName"
              type="button"
              class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-cyan-400/60 text-xs font-semibold text-cyan-300 flex items-center justify-center gap-2 transition"
              @click="pdfInputRef?.click()"
            >
              <Upload class="w-4 h-4 shrink-0" />
              Anexar PDF com roteiro pronto (até 3 MB)
            </button>

            <div
              v-else
              class="rounded-xl bg-cyan-500/10 border border-cyan-400/45 px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div class="flex items-center gap-2 min-w-0">
                <FileText class="w-4 h-4 text-cyan-300 shrink-0" />
                <div class="min-w-0">
                  <p class="text-xs font-bold text-slate-100 truncate">{{ pdfFileName }}</p>
                  <p class="text-[10px] text-cyan-300">{{ formattedPdfSize }} · PDF pronto para leitura</p>
                </div>
              </div>
              <button
                type="button"
                class="min-h-8 min-w-8 rounded-lg bg-slate-900 text-slate-300 hover:text-red-300 flex items-center justify-center shrink-0"
                aria-label="Remover PDF anexado"
                @click="clearPdf"
              >
                <X class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- Nível de ajuda da IA -->
          <div class="space-y-1.5">
            <span class="block text-xs font-semibold text-slate-300">
              Nível de ajuda da IA
            </span>
            <div class="grid grid-cols-3 gap-2">
              <button
                v-for="opt in AI_TRIP_HELP_LEVEL_OPTIONS"
                :key="opt.value"
                type="button"
                class="min-h-12 px-2 py-2 rounded-xl border text-center transition flex flex-col items-center justify-center"
                :class="
                  helpLevel === opt.value
                    ? 'bg-amber-400/15 border-amber-400 text-amber-200 shadow-xs'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-600 text-slate-300'
                "
                @click="selectHelpLevel(opt.value)"
              >
                <span class="text-xs font-extrabold leading-tight">{{ opt.label }}</span>
                <span class="text-[10px] opacity-80 leading-tight mt-0.5">{{ opt.subtitle }}</span>
              </button>
            </div>
            <p class="text-[11px] text-slate-400 leading-snug">
              {{ activeHelpOption.description }}
            </p>
          </div>

          <!-- Campo ampliado de especificações -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <label for="ai-trip-prompt" class="block text-xs font-semibold text-slate-300">
                {{ pdfBase64 ? 'Instruções extras sobre o PDF (opcional)' : 'Especificações da viagem *' }}
              </label>
              <span class="text-[10px] text-slate-500 tabular-nums">
                {{ promptText.length.toLocaleString('pt-BR') }} / 12.000
              </span>
            </div>
            <textarea
              id="ai-trip-prompt"
              v-model="promptText"
              rows="6"
              maxlength="12000"
              placeholder="Cole seu roteiro detalhado ou descreva a viagem. Ex.: Sair de Campo Grande até Curitiba em 2 dias, dormindo em Maringá e passando pela Rota da Serpente. Seguir exatamente essas paradas e horários..."
              class="w-full min-h-36 p-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 resize-y leading-relaxed"
            />
            <div class="flex flex-wrap gap-1.5 pt-0.5">
              <button
                v-for="chip in QUICK_CHIPS"
                :key="chip"
                type="button"
                class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 hover:border-amber-400/50 text-[11px] text-slate-300 font-semibold transition"
                @click="appendChip(chip)"
              >
                + {{ chip }}
              </button>
            </div>
          </div>

          <!-- Paradas obrigatórias / Âncoras antes de gerar -->
          <div class="rounded-2xl bg-slate-950 border border-amber-400/35 p-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold text-amber-200 inline-flex items-center gap-1.5">
                <Lock class="w-3.5 h-3.5 text-amber-300 shrink-0" />
                Paradas obrigatórias / Âncoras (opcional)
              </span>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/50 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1"
                @click="addAnchorDraft"
              >
                <Plus class="w-3 h-3" />
                Obrigatória
              </button>
            </div>

            <p class="text-[11px] text-slate-400 leading-snug">
              Ex.: Maringá para dormir na casa de parente, todos os pontos da Rota Biker para carimbo, revisão com hora marcada...
            </p>

            <div
              v-for="(anchor, idx) in anchorDrafts"
              :key="idx"
              class="rounded-xl bg-slate-900 border border-slate-800 p-2 space-y-1.5"
            >
              <div class="grid grid-cols-12 gap-1.5 items-center">
                <input
                  v-model="anchor.local"
                  type="text"
                  :placeholder="`Local ou endereço obrigatório ${idx + 1} (ex.: Maringá, Av. Brasil, 100)`"
                  class="col-span-11 min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  class="col-span-1 text-slate-500 hover:text-red-400 flex justify-center p-1"
                  aria-label="Remover ponto obrigatório"
                  @click="removeAnchorDraft(idx)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
              <div class="grid grid-cols-12 gap-1.5">
                <select
                  v-model="anchor.tipo_vinculo"
                  class="col-span-5 min-h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-amber-200 font-semibold"
                >
                  <option value="obrigatorio">Obrigatório</option>
                  <option value="pernoite">Pernoite</option>
                  <option value="compromisso">Compromisso</option>
                </select>
                <select
                  v-model="anchor.dia_numero"
                  class="col-span-3 min-h-8 px-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option :value="null">Dia auto</option>
                  <option v-for="d in 15" :key="d" :value="d">Dia {{ d }}</option>
                </select>
                <input
                  v-model="anchor.horario_limite"
                  type="text"
                  maxlength="5"
                  placeholder="Limite 17:00"
                  class="col-span-4 min-h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div class="space-y-1">
              <label for="ai-trip-start-date" class="block text-xs font-semibold text-slate-300">
                Data de saída (opc.)
              </label>
              <input
                id="ai-trip-start-date"
                v-model="dataPrevistaInicioInput"
                type="date"
                class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div class="space-y-1">
              <label for="ai-trip-days" class="block text-xs font-semibold text-slate-300">
                Duração (dias)
              </label>
              <select
                id="ai-trip-days"
                v-model="diasSelect"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              >
                <option :value="null">Automático</option>
                <option v-for="d in 10" :key="d" :value="d">{{ d }} {{ d === 1 ? 'dia' : 'dias' }}</option>
              </select>
            </div>

            <div class="space-y-1">
              <label for="ai-trip-style" class="block text-xs font-semibold text-slate-300">
                Estilo da rota
              </label>
              <select
                id="ai-trip-style"
                v-model="estiloSelect"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              >
                <option v-for="opt in STYLE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>
          </div>

          <button
            type="button"
            :disabled="!canGenerate"
            class="w-full min-h-12 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="handleGeneratePlan"
          >
            <LoaderCircle v-if="generating" class="w-4 h-4 animate-spin" />
            <Sparkles v-else class="w-4 h-4" />
            {{ generating ? 'Montando roadbook com IA...' : 'Montar rota com IA' }}
          </button>
        </div>

        <!-- ETAPA 2: REVISÃO EDITÁVEL ANTES DE SALVAR -->
        <div v-else class="space-y-3.5 max-h-[72vh] overflow-y-auto pr-1">
          <div class="space-y-2.5">
            <div class="space-y-1">
              <label class="block text-[11px] font-semibold text-slate-400">Título *</label>
              <input
                v-model="draftTitulo"
                type="text"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div class="grid grid-cols-3 gap-2">
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-400">Origem</label>
                <input
                  v-model="draftOrigem"
                  type="text"
                  class="w-full min-h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
                />
              </div>
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-400">Destino</label>
                <input
                  v-model="draftDestino"
                  type="text"
                  class="w-full min-h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
                />
              </div>
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-400">Km est.</label>
                <input
                  v-model="draftKmEstimadoStr"
                  type="text"
                  inputmode="numeric"
                  class="w-full min-h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-400">Data de saída</label>
                <input
                  v-model="draftDataPrevistaInicio"
                  type="date"
                  class="w-full min-h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
                />
              </div>
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-400">Data de chegada</label>
                <input
                  v-model="draftDataPrevistaFim"
                  type="date"
                  class="w-full min-h-10 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
                />
              </div>
            </div>

            <div class="space-y-1">
              <label class="block text-[11px] font-semibold text-slate-400">Observações da viagem</label>
              <textarea
                v-model="draftObservacoes"
                rows="2"
                class="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 resize-y"
              />
            </div>
          </div>

          <!-- Paradas editáveis -->
          <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-extrabold text-cyan-300">
                  Roadbook sugerido ({{ draftStops.length }} parada(s))
                </span>
                <span
                  v-if="draftProtectedCount > 0"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/45 text-[10px] font-extrabold text-amber-200 tabular-nums"
                >
                  <Lock class="w-2.5 h-2.5" />
                  {{ draftProtectedCount }} obrigatória(s)
                </span>
              </div>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-300 text-[11px] font-bold inline-flex items-center gap-1"
                @click="addDraftStop"
              >
                <Plus class="w-3 h-3" />
                Parada
              </button>
            </div>

            <div
              v-for="(stop, idx) in draftStops"
              :key="idx"
              class="rounded-xl bg-slate-900 border p-2.5 space-y-2"
              :class="isDraftStopProtected(stop) ? 'border-amber-400/45' : 'border-slate-800'"
            >
              <div class="grid grid-cols-12 gap-1.5 items-center">
                <select
                  v-model.number="stop.dia_numero"
                  class="col-span-3 min-h-9 px-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-100"
                >
                  <option v-for="d in 15" :key="d" :value="d">Dia {{ d }}</option>
                </select>
                <input
                  v-model="stop.titulo"
                  type="text"
                  placeholder="Nome da parada"
                  class="col-span-8 min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-50"
                />
                <button
                  type="button"
                  class="col-span-1 text-slate-500 hover:text-red-400 flex justify-center p-1"
                  aria-label="Remover parada gerada"
                  @click="removeDraftStop(idx)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>

              <div class="grid grid-cols-12 gap-1.5">
                <select
                  v-model="stop.tipo"
                  class="col-span-5 min-h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option v-for="opt in TRIP_STOP_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
                <input
                  v-model.number="stop.km_previsto"
                  type="number"
                  min="0"
                  placeholder="Km"
                  class="col-span-3 min-h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-100 tabular-nums"
                />
                <input
                  v-model="stop.local_busca"
                  type="text"
                  placeholder="Local p/ GPS"
                  class="col-span-4 min-h-9 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                />
              </div>

              <div class="grid grid-cols-2 gap-1.5">
                <input
                  v-model="stop.data_prevista"
                  type="date"
                  class="min-h-8 px-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200"
                />
                <input
                  v-model="stop.horario_previsto"
                  type="text"
                  maxlength="40"
                  placeholder="Horário (ex.: 06:00)"
                  class="min-h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200"
                />
              </div>

              <div class="grid grid-cols-12 gap-1.5">
                <select
                  :value="stop.tipo_vinculo ?? ''"
                  class="col-span-6 min-h-8 px-2 rounded-lg bg-slate-950 border text-[11px] font-semibold"
                  :class="
                    isDraftStopProtected(stop)
                      ? 'border-amber-400/45 text-amber-200'
                      : 'border-slate-800 text-slate-300'
                  "
                  aria-label="Vínculo da parada"
                  @change="onStopBindingChange(stop, $event)"
                >
                  <option value="">Vínculo: Auto (por tipo)</option>
                  <option
                    v-for="opt in TRIP_STOP_BINDING_OPTIONS"
                    :key="opt.value"
                    :value="opt.value"
                  >
                    {{ opt.label }}
                  </option>
                </select>
                <input
                  v-model="stop.janela_fecha"
                  type="text"
                  maxlength="5"
                  placeholder="Fecha 17:00"
                  class="col-span-3 min-h-8 px-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200 tabular-nums"
                />
                <input
                  v-model="stop.compromisso_ate"
                  type="text"
                  maxlength="5"
                  placeholder="Lim. 12:30"
                  class="col-span-3 min-h-8 px-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-200 tabular-nums"
                />
              </div>

              <input
                v-model="stop.observacoes"
                type="text"
                placeholder="Dica / observação da parada"
                class="w-full min-h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300"
              />
            </div>
          </div>

          <!-- Checklist sugerido -->
          <div
            v-if="draftChecklist.length > 0"
            class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2"
          >
            <label class="flex items-center justify-between gap-2 cursor-pointer">
              <span class="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                <Check class="w-3.5 h-3.5" />
                Incluir checklist sugerido ({{ draftChecklist.length }} itens)
              </span>
              <input
                v-model="includeAiChecklist"
                type="checkbox"
                class="w-4 h-4 accent-emerald-400 rounded"
              />
            </label>

            <ul v-if="includeAiChecklist" class="space-y-1.5">
              <li
                v-for="(item, idx) in draftChecklist"
                :key="idx"
                class="flex items-center justify-between gap-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5"
              >
                <div class="min-w-0 flex-1">
                  <input
                    v-model="item.titulo"
                    type="text"
                    class="w-full bg-transparent text-xs text-slate-100 focus:outline-none"
                  />
                  <span class="text-[10px] uppercase tracking-wider text-slate-500">
                    {{ getChecklistCategoryLabel(item.categoria) }}
                  </span>
                </div>
                <select
                  v-model="item.categoria"
                  class="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-[10px] text-slate-300"
                >
                  <option
                    v-for="cat in TRIP_CHECKLIST_CATEGORY_OPTIONS"
                    :key="cat.value"
                    :value="cat.value"
                  >
                    {{ cat.label }}
                  </option>
                </select>
                <button
                  type="button"
                  class="text-slate-500 hover:text-red-400 p-1"
                  aria-label="Remover item do checklist"
                  @click="removeChecklistItem(idx)"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </li>
            </ul>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              :disabled="saving"
              class="min-h-12 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
              @click="step = 'prompt'"
            >
              <ArrowLeft class="w-4 h-4" />
              Ajustar pedido
            </button>

            <button
              type="button"
              :disabled="saving || !draftTitulo.trim()"
              class="min-h-12 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
              @click="handleSaveGeneratedTrip"
            >
              <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
              {{ saving ? 'Salvando...' : 'Criar Viagem Completa' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
