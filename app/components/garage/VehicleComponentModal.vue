<script setup lang="ts">
import { AlertTriangle, LoaderCircle, RefreshCw, Sparkles, X } from 'lucide-vue-next'
import { parsePtBrNumber } from '~/utils/fuelCalculations'
import { diffDaysIso } from '~/utils/maintenanceCalculations'
import {
  COMPONENT_POSITION_OPTIONS,
  COMPONENT_TYPE_OPTIONS,
  TIRE_USAGE_PRESETS,
  getComponentPositionLabel,
  getComponentTypeLabel,
  parseTireDotToIsoDate,
  type TireUsagePreset,
  type VehicleComponentPosition,
  type VehicleComponentRecord,
  type VehicleComponentType,
} from '~/utils/vehicleLifecycle'

const props = defineProps<{
  modelValue: boolean
  vehicleId: string
  vehicleType: string
  mode: 'create' | 'edit' | 'replace'
  targetComponent: VehicleComponentRecord | null
  defaultType?: VehicleComponentType
  currentOdoKm: number | null
  isOnline: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [message: string]
}>()

const { createComponent, updateComponent, replaceComponent } = useVehicleLifecycle()

// Campos de encerramento (apenas modo replace)
const dataRemocao = ref('')
const odoRemocaoStr = ref('')
const motivoTroca = ref('Desgaste natural / limite TWI')
const installNext = ref(true)
const logInMaintenance = ref(true)
const oficinaNome = ref('')

// Campos do componente (novo ou editando)
const tipoComponente = ref<VehicleComponentType>('pneu')
const posicao = ref<VehicleComponentPosition>('traseiro')
const marca = ref('')
const modelo = ref('')
const especificacao = ref('')
const dotCodigo = ref('')
const dataInstalacao = ref('')
const odoInstalacaoStr = ref('')
const vidaUtilKmStr = ref('')
const vidaUtilMesesStr = ref('')
const garantiaMesesStr = ref('')
const sulcoMmStr = ref('')
const severoReduzMetade = ref(false)
const valorPagoStr = ref('')
const observacoes = ref('')

const saving = ref(false)
const errorMsg = ref<string | null>(null)

function todayIsoLocal(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseOptionalInt(raw: string): number | null {
  const cleaned = raw.trim()
  if (!cleaned) {
    return null
  }
  const n = Number.parseInt(cleaned, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function applyDefaultsForType(t: VehicleComponentType) {
  if (t === 'pneu') {
    if (props.vehicleType === 'carro') {
      posicao.value = 'jogo_completo'
      vidaUtilKmStr.value = '45000'
      vidaUtilMesesStr.value = '60'
      severoReduzMetade.value = false
    } else {
      posicao.value = 'traseiro'
      vidaUtilKmStr.value = '12000'
      vidaUtilMesesStr.value = '60'
      severoReduzMetade.value = true
    }
    garantiaMesesStr.value = ''
  } else if (t === 'bateria') {
    posicao.value = 'unico'
    vidaUtilKmStr.value = ''
    vidaUtilMesesStr.value = '36'
    garantiaMesesStr.value = '12'
    severoReduzMetade.value = false
  } else if (t === 'transmissao') {
    posicao.value = 'unico'
    vidaUtilKmStr.value = props.vehicleType === 'carro' ? '60000' : '20000'
    vidaUtilMesesStr.value = props.vehicleType === 'carro' ? '60' : ''
    garantiaMesesStr.value = ''
    severoReduzMetade.value = true
  } else {
    posicao.value = 'dianteiro'
    vidaUtilKmStr.value = '10000'
    vidaUtilMesesStr.value = ''
    garantiaMesesStr.value = ''
    severoReduzMetade.value = true
  }
}

watch(
  () => [props.modelValue, props.mode, props.targetComponent, props.defaultType] as const,
  ([open, mode, target, defType]) => {
    if (!open) {
      return
    }
    errorMsg.value = null
    const today = todayIsoLocal()
    const odoStr = props.currentOdoKm !== null ? String(props.currentOdoKm) : ''

    if (mode === 'edit' && target) {
      tipoComponente.value = target.tipo_componente as VehicleComponentType
      posicao.value = target.posicao as VehicleComponentPosition
      marca.value = target.marca
      modelo.value = target.modelo ?? ''
      especificacao.value = target.especificacao ?? ''
      dotCodigo.value = target.dot_codigo ?? ''
      dataInstalacao.value = target.data_instalacao.slice(0, 10)
      odoInstalacaoStr.value = String(target.odo_instalacao)
      vidaUtilKmStr.value = target.vida_util_km !== null ? String(target.vida_util_km) : ''
      vidaUtilMesesStr.value =
        target.vida_util_meses !== null ? String(target.vida_util_meses) : ''
      garantiaMesesStr.value = target.garantia_meses !== null ? String(target.garantia_meses) : ''
      sulcoMmStr.value =
        target.sulco_atual_mm !== null ? Number(target.sulco_atual_mm).toFixed(1).replace('.', ',') : ''
      severoReduzMetade.value = Boolean(target.severo_reduz_metade)
      valorPagoStr.value = target.valor_pago
        ? Number(target.valor_pago).toFixed(2).replace('.', ',')
        : ''
      observacoes.value = target.observacoes ?? ''
    } else if (mode === 'replace' && target) {
      dataRemocao.value = today
      odoRemocaoStr.value = odoStr
      motivoTroca.value = target.tipo_componente === 'pneu' ? 'Desgaste / limite TWI' : 'Troca preventiva / fim de vida útil'
      installNext.value = true
      logInMaintenance.value = true
      oficinaNome.value = ''

      tipoComponente.value = target.tipo_componente as VehicleComponentType
      posicao.value = target.posicao as VehicleComponentPosition
      marca.value = ''
      modelo.value = ''
      especificacao.value = target.especificacao ?? ''
      dotCodigo.value = ''
      dataInstalacao.value = today
      odoInstalacaoStr.value = odoStr
      vidaUtilKmStr.value = target.vida_util_km !== null ? String(target.vida_util_km) : ''
      vidaUtilMesesStr.value =
        target.vida_util_meses !== null ? String(target.vida_util_meses) : ''
      garantiaMesesStr.value = target.garantia_meses !== null ? String(target.garantia_meses) : ''
      sulcoMmStr.value = ''
      severoReduzMetade.value = Boolean(target.severo_reduz_metade)
      valorPagoStr.value = ''
      observacoes.value = ''
    } else {
      const initType = defType ?? 'pneu'
      tipoComponente.value = initType
      marca.value = ''
      modelo.value = ''
      especificacao.value = ''
      dotCodigo.value = ''
      dataInstalacao.value = today
      odoInstalacaoStr.value = odoStr
      sulcoMmStr.value = ''
      valorPagoStr.value = ''
      observacoes.value = ''
      applyDefaultsForType(initType)
    }
  },
  { immediate: true },
)

const filteredTirePresets = computed(() => {
  return TIRE_USAGE_PRESETS.filter(
    (p) => p.vehicleType === 'ambos' || p.vehicleType === (props.vehicleType === 'carro' ? 'carro' : 'moto'),
  )
})

function applyTirePreset(preset: TireUsagePreset) {
  vidaUtilKmStr.value = String(preset.vidaUtilKm)
  vidaUtilMesesStr.value = String(preset.vidaUtilMeses)
  severoReduzMetade.value = preset.severoReduzMetade
}

const dotParsedPreview = computed(() => {
  return parseTireDotToIsoDate(dotCodigo.value)
})

const retirementPreview = computed(() => {
  if (props.mode !== 'replace' || !props.targetComponent) {
    return null
  }
  const odoFim = parseOptionalInt(odoRemocaoStr.value)
  const kmRodados =
    odoFim !== null ? Math.max(0, odoFim - props.targetComponent.odo_instalacao) : null
  const dias = dataRemocao.value
    ? diffDaysIso(props.targetComponent.data_instalacao, dataRemocao.value)
    : null
  const meses = dias !== null && dias >= 0 ? (dias / 30.4375).toFixed(1).replace('.', ',') : null
  const valor = Number(props.targetComponent.valor_pago) || 0
  const custoKm = kmRodados && kmRodados > 0 && valor > 0 ? valor / kmRodados : null

  return { kmRodados, meses, custoKm }
})

const modalTitle = computed(() => {
  if (props.mode === 'replace') {
    return `Trocar ${getComponentTypeLabel(props.targetComponent?.tipo_componente ?? tipoComponente.value)}`
  }
  if (props.mode === 'edit') {
    return `Editar ${getComponentTypeLabel(tipoComponente.value)}`
  }
  return 'Novo Pneu ou Componente'
})

async function handleSubmit() {
  if (!props.isOnline) {
    errorMsg.value = 'Conecte-se à internet para salvar alterações.'
    return
  }

  errorMsg.value = null

  if (props.mode === 'replace' && props.targetComponent) {
    const odoFim = parseOptionalInt(odoRemocaoStr.value)
    if (odoFim === null) {
      errorMsg.value = 'Informe o odômetro na retirada do componente antigo.'
      return
    }

    let nextInput = null
    if (installNext.value) {
      if (!marca.value.trim()) {
        errorMsg.value = 'Informe a marca do novo componente.'
        return
      }
      const odoInst = parseOptionalInt(odoInstalacaoStr.value)
      if (odoInst === null) {
        errorMsg.value = 'Informe o odômetro de instalação do novo componente.'
        return
      }
      const valorNum = valorPagoStr.value.trim() ? parsePtBrNumber(valorPagoStr.value) : 0
      if (valorNum === null || valorNum < 0) {
        errorMsg.value = 'Informe um valor pago válido.'
        return
      }
      const sulcoNum = sulcoMmStr.value.trim() ? parsePtBrNumber(sulcoMmStr.value) : null
      nextInput = {
        tipo_componente: tipoComponente.value,
        posicao: posicao.value,
        marca: marca.value.trim(),
        modelo: modelo.value.trim() || null,
        especificacao: especificacao.value.trim() || null,
        dot_codigo: tipoComponente.value === 'pneu' ? dotCodigo.value.trim() || null : null,
        data_instalacao: dataInstalacao.value || todayIsoLocal(),
        odo_instalacao: odoInst,
        vida_util_km: parseOptionalInt(vidaUtilKmStr.value),
        vida_util_meses: parseOptionalInt(vidaUtilMesesStr.value),
        garantia_meses:
          tipoComponente.value === 'bateria' ? parseOptionalInt(garantiaMesesStr.value) : null,
        sulco_atual_mm: tipoComponente.value === 'pneu' ? sulcoNum : null,
        severo_reduz_metade: severoReduzMetade.value,
        valor_pago: Number(valorNum.toFixed(2)),
        observacoes: observacoes.value.trim() || null,
      }
    }

    saving.value = true
    try {
      await replaceComponent(props.targetComponent, {
        dataRemocao: dataRemocao.value || todayIsoLocal(),
        odoRemocao: odoFim,
        motivoTroca: motivoTroca.value.trim() || null,
        nextComponent: nextInput,
        logInMaintenance: logInMaintenance.value,
        oficinaNome: oficinaNome.value.trim() || null,
      })
      emit('saved', installNext.value ? 'Troca registrada com histórico de durabilidade!' : 'Componente encerrado.')
      emit('update:modelValue', false)
    } catch (err) {
      errorMsg.value = err instanceof Error ? err.message : 'Erro ao registrar troca.'
    } finally {
      saving.value = false
    }
    return
  }

  if (!marca.value.trim()) {
    errorMsg.value = 'Informe a marca do componente (ex.: Michelin, Pirelli, Moura).'
    return
  }
  const odoInst = parseOptionalInt(odoInstalacaoStr.value)
  if (odoInst === null) {
    errorMsg.value = 'Informe o odômetro de instalação (km).'
    return
  }
  const valorNum = valorPagoStr.value.trim() ? parsePtBrNumber(valorPagoStr.value) : 0
  if (valorNum === null || valorNum < 0) {
    errorMsg.value = 'Informe um valor pago válido.'
    return
  }
  const sulcoNum = sulcoMmStr.value.trim() ? parsePtBrNumber(sulcoMmStr.value) : null

  const payload = {
    tipo_componente: tipoComponente.value,
    posicao: posicao.value,
    marca: marca.value.trim(),
    modelo: modelo.value.trim() || null,
    especificacao: especificacao.value.trim() || null,
    dot_codigo: tipoComponente.value === 'pneu' ? dotCodigo.value.trim() || null : null,
    data_instalacao: dataInstalacao.value || todayIsoLocal(),
    odo_instalacao: odoInst,
    vida_util_km: parseOptionalInt(vidaUtilKmStr.value),
    vida_util_meses: parseOptionalInt(vidaUtilMesesStr.value),
    garantia_meses:
      tipoComponente.value === 'bateria' ? parseOptionalInt(garantiaMesesStr.value) : null,
    sulco_atual_mm: tipoComponente.value === 'pneu' ? sulcoNum : null,
    severo_reduz_metade: severoReduzMetade.value,
    valor_pago: Number(valorNum.toFixed(2)),
    observacoes: observacoes.value.trim() || null,
  }

  saving.value = true
  try {
    if (props.mode === 'edit' && props.targetComponent) {
      await updateComponent(props.targetComponent, payload)
      emit('saved', `${getComponentTypeLabel(tipoComponente.value)} atualizado.`)
    } else {
      await createComponent(props.vehicleId, payload)
      emit('saved', `${getComponentTypeLabel(tipoComponente.value)} cadastrado.`)
    }
    emit('update:modelValue', false)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'Erro ao salvar componente.'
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
      :aria-label="modalTitle"
    >
      <form
        class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3.5 shadow-2xl my-auto max-h-[88vh] overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 class="text-lg font-extrabold text-slate-50">{{ modalTitle }}</h2>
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

        <!-- Bloco de encerramento do componente anterior (modo replace) -->
        <div
          v-if="mode === 'replace' && targetComponent"
          class="rounded-2xl bg-slate-950 border border-amber-500/40 p-3.5 space-y-2.5"
        >
          <div class="space-y-0.5">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Encerrando atual ({{ getComponentPositionLabel(targetComponent.posicao) }})
            </span>
            <p class="text-sm font-extrabold text-slate-50">
              {{ targetComponent.marca }} {{ targetComponent.modelo || '' }}
            </p>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Data da troca *</label>
              <input
                v-model="dataRemocao"
                type="date"
                required
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50"
              />
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] text-slate-400">Odômetro na troca *</label>
              <input
                v-model="odoRemocaoStr"
                type="text"
                inputmode="numeric"
                required
                class="w-full min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <div
            v-if="retirementPreview"
            class="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-[11px] text-emerald-300 font-bold tabular-nums"
          >
            Durabilidade apurada:
            {{ retirementPreview.kmRodados !== null ? `${retirementPreview.kmRodados.toLocaleString('pt-BR')} km` : '—' }}
            <span v-if="retirementPreview.meses !== null"> · {{ retirementPreview.meses }} meses</span>
            <span v-if="retirementPreview.custoKm !== null">
              · R$ {{ retirementPreview.custoKm.toFixed(3).replace('.', ',') }}/km
            </span>
          </div>

          <input
            v-model="motivoTroca"
            type="text"
            placeholder="Motivo (ex.: Limite TWI, desgaste, furo)"
            class="w-full min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
          />

          <label class="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
            <input v-model="installNext" type="checkbox" class="w-4 h-4 accent-cyan-400 rounded" />
            Instalar componente substituto agora
          </label>
        </div>

        <!-- Campos do componente (criar, editar, ou novo substituto) -->
        <template v-if="mode !== 'replace' || installNext">
          <div v-if="mode === 'create'" class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Tipo *</label>
              <select
                v-model="tipoComponente"
                class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
                @change="applyDefaultsForType(tipoComponente)"
              >
                <option v-for="opt in COMPONENT_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Posição</label>
              <select
                v-model="posicao"
                class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
              >
                <option v-for="opt in COMPONENT_POSITION_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>
          </div>

          <div v-else-if="mode === 'edit'" class="space-y-1">
            <label class="block text-xs font-semibold text-slate-300">Posição</label>
            <select
              v-model="posicao"
              class="w-full min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
            >
              <option v-for="opt in COMPONENT_POSITION_OPTIONS" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>

          <!-- Presets rápidos para Pneu -->
          <div v-if="tipoComponente === 'pneu'" class="space-y-1.5">
            <span class="text-[11px] font-semibold text-cyan-300 flex items-center gap-1">
              <Sparkles class="w-3.5 h-3.5" />
              Recomendação rápida por perfil de uso:
            </span>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in filteredTirePresets"
                :key="preset.id"
                type="button"
                class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-[11px] font-semibold text-slate-200"
                @click="applyTirePreset(preset)"
              >
                {{ preset.label }} ({{ (preset.vidaUtilKm / 1000).toFixed(0) }}k km)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Marca *</label>
              <input
                v-model="marca"
                type="text"
                required
                :placeholder="tipoComponente === 'pneu' ? 'Ex.: Michelin / Pirelli' : tipoComponente === 'bateria' ? 'Ex.: Moura / Yuasa' : 'Ex.: DID / Cobreq'"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Modelo</label>
              <input
                v-model="modelo"
                type="text"
                :placeholder="tipoComponente === 'pneu' ? 'Ex.: Anakee Adventure' : 'Ex.: AGM 12V'"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
              />
            </div>
          </div>

          <div class="grid gap-2.5" :class="tipoComponente === 'pneu' ? 'grid-cols-3' : 'grid-cols-1'">
            <div :class="tipoComponente === 'pneu' ? 'col-span-2 space-y-1' : 'space-y-1'">
              <label class="block text-xs font-semibold text-slate-300">
                {{ tipoComponente === 'pneu' ? 'Medida / Especificação' : 'Especificação' }}
              </label>
              <input
                v-model="especificacao"
                type="text"
                :placeholder="tipoComponente === 'pneu' ? 'Ex.: 150/70 R17 69V' : 'Ex.: 12V 9Ah / Passo 520'"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
              />
            </div>

            <div v-if="tipoComponente === 'pneu'" class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">DOT (SSAA)</label>
              <input
                v-model="dotCodigo"
                type="text"
                maxlength="7"
                placeholder="Ex.: 2426"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <p v-if="tipoComponente === 'pneu' && dotParsedPreview" class="text-[11px] text-cyan-300">
            Fabricação DOT detectada: {{ dotParsedPreview }} (validade 5 anos considerada automaticamente)
          </p>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Data instalação *</label>
              <input
                v-model="dataInstalacao"
                type="date"
                required
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Km instalação *</label>
              <input
                v-model="odoInstalacaoStr"
                type="text"
                inputmode="numeric"
                required
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Vida útil recom. (km)</label>
              <input
                v-model="vidaUtilKmStr"
                type="number"
                min="0"
                placeholder="Ex.: 12000"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Validade (meses)</label>
              <input
                v-model="vidaUtilMesesStr"
                type="number"
                min="0"
                placeholder="Ex.: 60"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div v-if="tipoComponente === 'pneu'" class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Sulco atual (mm)</label>
              <input
                v-model="sulcoMmStr"
                type="text"
                inputmode="decimal"
                placeholder="Ex.: 5,5 (TWI 1,6)"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>

            <div v-else-if="tipoComponente === 'bateria'" class="space-y-1">
              <label class="block text-xs font-semibold text-slate-300">Garantia (meses)</label>
              <input
                v-model="garantiaMesesStr"
                type="number"
                min="0"
                placeholder="Ex.: 12"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>

            <div class="space-y-1" :class="tipoComponente !== 'pneu' && tipoComponente !== 'bateria' ? 'col-span-2' : ''">
              <label class="block text-xs font-semibold text-slate-300">Valor pago (R$)</label>
              <input
                v-model="valorPagoStr"
                type="text"
                inputmode="decimal"
                placeholder="0,00"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 tabular-nums"
              />
            </div>
          </div>

          <label class="flex items-center gap-2.5 min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
            <input
              v-model="severoReduzMetade"
              type="checkbox"
              class="w-4 h-4 accent-amber-400 rounded"
            />
            <span class="text-xs font-semibold text-slate-200">
              Reduzir km recomendado em 50% no Modo Uso Severo
            </span>
          </label>

          <input
            v-model="observacoes"
            type="text"
            placeholder="Observações (loja, calibragem ideal, notas)"
            class="w-full min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100"
          />
        </template>

        <div v-if="mode === 'replace'" class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
          <label class="flex items-center gap-2 text-xs font-semibold text-emerald-300 cursor-pointer">
            <input v-model="logInMaintenance" type="checkbox" class="w-4 h-4 accent-emerald-400 rounded" />
            Lançar também no Histórico de Manutenções
          </label>
          <input
            v-if="logInMaintenance"
            v-model="oficinaNome"
            type="text"
            placeholder="Oficina / Borracharia (opcional)"
            class="w-full min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
          />
        </div>

        <button
          type="submit"
          :disabled="saving || !isOnline"
          class="w-full min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        >
          <LoaderCircle v-if="saving" class="w-4 h-4 animate-spin" />
          <RefreshCw v-else-if="mode === 'replace'" class="w-4 h-4" />
          {{
            saving
              ? 'Salvando...'
              : mode === 'replace'
                ? 'Confirmar Troca'
                : mode === 'edit'
                  ? 'Salvar Alterações'
                  : 'Cadastrar Componente'
          }}
        </button>
      </form>
    </div>
  </Teleport>
</template>

