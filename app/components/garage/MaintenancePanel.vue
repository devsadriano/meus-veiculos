<script setup lang="ts">
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileText,
  Gauge,
  LoaderCircle,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-vue-next'
import type { Tables } from '~/types/database.types'
import MaintenanceEntryModal, {
  type MaintenanceEntryPrefill,
} from '~/components/garage/MaintenanceEntryModal.vue'
import MaintenancePlanModal from '~/components/garage/MaintenancePlanModal.vue'
import {
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
  getMaintenanceCategoryLabel,
  getMaintenanceTypeLabel,
  summarizeMaintenance,
  type EvaluatedMaintenancePlan,
  type MaintenanceCategory,
  type MaintenanceEntryType,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
} from '~/utils/maintenanceCalculations'

const props = defineProps<{
  vehicle: Tables<'veiculos'>
  isOnline: boolean
}>()

const { updateVehicle } = useActiveVehicle()
const { combinedEntries, fetchEntries } = useFuelStats()
const {
  plans,
  maintenances,
  loading,
  error,
  fetchMaintenance,
  applyDefaultMaintenancePlan,
  updatePlan,
  deletePlan,
  deleteMaintenance,
  getReceiptUrl,
} = useMaintenance()

const subTab = ref<'alertas' | 'historico' | 'plano'>('alertas')
const applyingPreset = ref(false)
const togglingSevere = ref(false)
const feedbackMsg = ref<string | null>(null)
const actionError = ref<string | null>(null)

const showEntryModal = ref(false)
const editingEntry = ref<MaintenanceRecord | null>(null)
const entryPrefill = ref<MaintenanceEntryPrefill | null>(null)

const showPlanModal = ref(false)
const editingPlan = ref<MaintenancePlanRecord | null>(null)

const confirmDeleteEntryId = ref<string | null>(null)
const deletingEntryId = ref<string | null>(null)
const confirmDeletePlanId = ref<string | null>(null)
const deletingPlanId = ref<string | null>(null)
const openingReceiptId = ref<string | null>(null)

watch(
  () => props.vehicle.id,
  async (vid) => {
    confirmDeleteEntryId.value = null
    confirmDeletePlanId.value = null
    actionError.value = null
    if (vid) {
      await Promise.all([fetchMaintenance(vid, true), fetchEntries(vid)])
    }
  },
  { immediate: true },
)

const currentOdoKm = computed(() => {
  const fuelOdos = combinedEntries.value
    .filter((e) => e.veiculo_id === props.vehicle.id)
    .map((e) => e.odo_km)
  const maintOdos = maintenances.value.map((m) => m.odo_km)
  return computeCurrentVehicleOdometer(fuelOdos, maintOdos)
})

const evaluatedPlans = computed(() => {
  return evaluateAllMaintenancePlans(
    plans.value,
    props.vehicle,
    maintenances.value,
    currentOdoKm.value,
  )
})

const maintenanceSummary = computed(() => {
  return summarizeMaintenance(evaluatedPlans.value, maintenances.value, currentOdoKm.value)
})

const isCfmotoPreset = computed(() => {
  const txt = `${props.vehicle.marca} ${props.vehicle.modelo} ${props.vehicle.apelido}`.toLowerCase()
  return txt.includes('ibex') || txt.includes('700mt') || txt.includes('cfmoto')
})

const presetButtonLabel = computed(() => {
  if (isCfmotoPreset.value) {
    return 'Carregar plano oficial CFMOTO IBEX 700'
  }
  return props.vehicle.tipo === 'carro'
    ? 'Carregar plano sugerido (Carro)'
    : 'Carregar plano sugerido (Moto)'
})

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatIsoDateBr(iso: string | null): string {
  if (!iso) {
    return '—'
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) {
    return iso
  }
  return `${m[3]}/${m[2]}/${m[1]}`
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'vencido':
      return 'bg-red-500/20 border-red-400/60 text-red-200'
    case 'atencao':
      return 'bg-amber-500/20 border-amber-400/60 text-amber-200'
    case 'em_dia':
      return 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
    default:
      return 'bg-slate-800 border-slate-700 text-slate-300'
  }
}

function getCardBorderClass(status: string): string {
  switch (status) {
    case 'vencido':
      return 'border-red-500/50'
    case 'atencao':
      return 'border-amber-500/45'
    case 'em_dia':
      return 'border-slate-800'
    default:
      return 'border-slate-800'
  }
}

async function handleLoadPreset() {
  if (!props.isOnline || applyingPreset.value) {
    return
  }
  applyingPreset.value = true
  actionError.value = null
  try {
    await applyDefaultMaintenancePlan(props.vehicle)
    feedbackMsg.value = `Plano sugerido carregado para ${props.vehicle.apelido}.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao carregar plano sugerido.'
  } finally {
    applyingPreset.value = false
  }
}

async function handleToggleSevereMode() {
  if (!props.isOnline || togglingSevere.value) {
    return
  }
  togglingSevere.value = true
  actionError.value = null
  try {
    const nextVal = !props.vehicle.modo_uso_severo
    await updateVehicle(props.vehicle.id, { modo_uso_severo: nextVal })
    feedbackMsg.value = nextVal
      ? 'Modo uso severo ativado: itens ▲ reduzidos em 50%.'
      : 'Modo uso severo desativado: intervalos padrão restaurados.'
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar modo de uso.'
  } finally {
    togglingSevere.value = false
  }
}

function openNewEntry(item?: EvaluatedMaintenancePlan) {
  editingEntry.value = null
  if (item) {
    const isFixed = item.plan.tipo_regra === 'marco_fixo'
    const tipo: MaintenanceEntryType = isFixed ? 'revisao_garantia' : 'preventiva'
    entryPrefill.value = {
      planoId: item.plan.id,
      titulo:
        isFixed && item.nextMarcoKm
          ? `Revisão ${item.nextMarcoKm.toLocaleString('pt-BR')} km`
          : item.plan.nome,
      tipo,
      categoria: (item.plan.categoria as MaintenanceCategory) || 'revisao',
      marcoKm: isFixed ? item.nextMarcoKm : null,
    }
  } else {
    entryPrefill.value = null
  }
  showEntryModal.value = true
}

function openEditEntry(entry: MaintenanceRecord) {
  entryPrefill.value = null
  editingEntry.value = entry
  showEntryModal.value = true
}

function openNewPlan() {
  editingPlan.value = null
  showPlanModal.value = true
}

function openEditPlan(plan: MaintenancePlanRecord) {
  editingPlan.value = plan
  showPlanModal.value = true
}

async function handleTogglePlanActive(plan: MaintenancePlanRecord) {
  if (!props.isOnline) {
    return
  }
  actionError.value = null
  try {
    await updatePlan(plan.id, props.vehicle.id, { ativo: !plan.ativo })
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar regra.'
  }
}

async function handleDeleteEntry(entry: MaintenanceRecord) {
  deletingEntryId.value = entry.id
  actionError.value = null
  try {
    await deleteMaintenance(entry)
    confirmDeleteEntryId.value = null
    feedbackMsg.value = `Manutenção "${entry.titulo}" excluída.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao excluir manutenção.'
  } finally {
    deletingEntryId.value = null
  }
}

async function handleDeletePlan(plan: MaintenancePlanRecord) {
  deletingPlanId.value = plan.id
  actionError.value = null
  try {
    await deletePlan(plan)
    confirmDeletePlanId.value = null
    feedbackMsg.value = `Regra "${plan.nome}" removida do plano.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao remover regra.'
  } finally {
    deletingPlanId.value = null
  }
}

async function handleOpenReceipt(entry: MaintenanceRecord) {
  if (!entry.comprovante_url || openingReceiptId.value) {
    return
  }
  openingReceiptId.value = entry.id
  actionError.value = null
  try {
    const url = await getReceiptUrl(entry.comprovante_url)
    if (!url) {
      actionError.value = 'Não foi possível gerar o link do comprovante.'
      return
    }
    if (import.meta.client) {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  } finally {
    openingReceiptId.value = null
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Feedback & erros -->
    <div
      v-if="feedbackMsg"
      class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2"
    >
      <span class="flex items-center gap-2">
        <CheckCircle2 class="w-4 h-4 text-emerald-300 shrink-0" />
        {{ feedbackMsg }}
      </span>
      <button type="button" class="text-emerald-300 p-1" @click="feedbackMsg = null">
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div
      v-if="actionError || error"
      class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
      role="alert"
    >
      <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
      <span>{{ actionError || error }}</span>
    </div>

    <!-- 4 KPIs de Manutenção & Garantia -->
    <section class="grid grid-cols-2 gap-2.5 tabular-nums">
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Odômetro Atual
        </span>
        <p class="mt-0.5 text-lg font-extrabold text-slate-50">
          {{ currentOdoKm !== null ? `${currentOdoKm.toLocaleString('pt-BR')} km` : '—' }}
        </p>
        <span class="text-[11px] text-slate-500">Abastec. + Manutenções</span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Saúde do Plano
        </span>
        <p
          class="mt-0.5 text-lg font-extrabold"
          :class="
            maintenanceSummary.vencidos > 0
              ? 'text-red-300'
              : maintenanceSummary.atencao > 0
                ? 'text-amber-300'
                : 'text-emerald-300'
          "
        >
          {{
            maintenanceSummary.vencidos > 0
              ? `${maintenanceSummary.vencidos} vencido(s)`
              : maintenanceSummary.atencao > 0
                ? `${maintenanceSummary.atencao} atenção`
                : evaluatedPlans.length > 0
                  ? 'Em dia'
                  : 'Sem plano'
          }}
        </p>
        <span class="text-[11px] text-slate-500">
          {{ evaluatedPlans.length }} regra(s) ativa(s)
        </span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Próximo Marco
        </span>
        <p class="mt-0.5 text-sm font-extrabold text-cyan-300 truncate">
          {{ maintenanceSummary.proximoAlerta?.plan.nome ?? '—' }}
        </p>
        <span class="text-[11px] text-slate-400 truncate block">
          <template v-if="maintenanceSummary.proximoAlerta?.kmRestantes !== null && maintenanceSummary.proximoAlerta?.kmRestantes !== undefined">
            {{
              maintenanceSummary.proximoAlerta.kmRestantes >= 0
                ? `Em ${maintenanceSummary.proximoAlerta.kmRestantes.toLocaleString('pt-BR')} km`
                : `${Math.abs(maintenanceSummary.proximoAlerta.kmRestantes).toLocaleString('pt-BR')} km além`
            }}
          </template>
          <template v-else-if="maintenanceSummary.proximoAlerta?.proximaDataIso">
            Até {{ formatIsoDateBr(maintenanceSummary.proximoAlerta.proximaDataIso) }}
          </template>
          <template v-else>
            Configure seu plano
          </template>
        </span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Investido
        </span>
        <p class="mt-0.5 text-lg font-extrabold text-slate-50">
          {{ currencyFormatter.format(maintenanceSummary.totalGasto) }}
        </p>
        <span class="text-[11px] text-slate-500">
          {{ maintenanceSummary.totalRegistros }} serviço(s)
          <template v-if="maintenanceSummary.custoPorKm !== null">
            · R$ {{ maintenanceSummary.custoPorKm.toFixed(2).replace('.', ',') }}/km
          </template>
        </span>
      </div>
    </section>

    <!-- Barra de ação rápida: Modo Uso Severo + Botão Registrar -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          :disabled="!isOnline || togglingSevere"
          class="min-h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition disabled:opacity-50"
          :class="
            vehicle.modo_uso_severo
              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
              : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-amber-400/50'
          "
          @click="handleToggleSevereMode"
        >
          <ShieldCheck class="w-4 h-4" />
          Uso Severo (▲ -50%): {{ vehicle.modo_uso_severo ? 'ATIVADO' : 'Desativado' }}
        </button>

        <span v-if="vehicle.data_entrega || vehicle.data_emissao_nf" class="text-[11px] text-slate-400 flex items-center gap-1">
          <Calendar class="w-3.5 h-3.5 text-cyan-400" />
          Entrega/NF: {{ formatIsoDateBr(vehicle.data_entrega || vehicle.data_emissao_nf) }}
        </span>
      </div>

      <button
        type="button"
        :disabled="!isOnline"
        class="w-full min-h-13 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
        @click="openNewEntry()"
      >
        <Plus class="w-4 h-4" />
        Registrar Revisão / Manutenção
      </button>

      <p
        v-if="!vehicle.data_entrega && !vehicle.data_emissao_nf"
        class="text-[11px] text-slate-400 leading-relaxed"
      >
        Dica: edite {{ vehicle.apelido }} na aba Meus Veículos para informar a <strong>Data de entrega</strong> e ativar alertas de prazo em meses da garantia.
      </p>
    </section>

    <!-- Sub-abas: Alertas | Histórico | Configurar Plano -->
    <div class="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-900 border border-slate-800">
      <button
        type="button"
        class="min-h-11 rounded-xl text-xs font-bold transition"
        :class="subTab === 'alertas' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'alertas'"
      >
        Alertas ({{ evaluatedPlans.length }})
      </button>
      <button
        type="button"
        class="min-h-11 rounded-xl text-xs font-bold transition"
        :class="subTab === 'historico' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'historico'"
      >
        Histórico ({{ maintenances.length }})
      </button>
      <button
        type="button"
        class="min-h-11 rounded-xl text-xs font-bold transition"
        :class="subTab === 'plano' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'plano'"
      >
        Plano ({{ plans.length }})
      </button>
    </div>

    <div v-if="loading && plans.length === 0 && maintenances.length === 0" class="py-10 flex justify-center">
      <LoaderCircle class="w-6 h-6 text-cyan-400 animate-spin" />
    </div>

    <!-- SUB-ABA 1: ALERTAS & GARANTIA -->
    <section v-else-if="subTab === 'alertas'" class="space-y-3">
      <div
        v-if="plans.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-3"
      >
        <Wrench class="w-8 h-8 text-amber-400 mx-auto" />
        <div class="space-y-1">
          <h3 class="text-base font-extrabold text-slate-50">
            Nenhum plano configurado para {{ vehicle.apelido }}
          </h3>
          <p class="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
            Carregue o plano pronto com marcos de garantia e itens de desgaste ou crie suas próprias regras personalizadas.
          </p>
        </div>
        <div class="space-y-2 pt-1">
          <button
            type="button"
            :disabled="applyingPreset || !isOnline"
            class="w-full min-h-12 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="handleLoadPreset"
          >
            <LoaderCircle v-if="applyingPreset" class="w-4 h-4 animate-spin" />
            <Sparkles v-else class="w-4 h-4" />
            {{ applyingPreset ? 'Carregando plano...' : presetButtonLabel }}
          </button>

          <button
            type="button"
            :disabled="!isOnline"
            class="w-full min-h-11 px-4 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
            @click="openNewPlan"
          >
            <Plus class="w-4 h-4" />
            Criar regra manual
          </button>
        </div>
      </div>

      <ul v-else class="space-y-2.5">
        <li
          v-for="item in evaluatedPlans"
          :key="item.plan.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider"
                  :class="getStatusBadgeClass(item.status)"
                >
                  {{ item.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300">
                  {{ item.plan.tipo_regra === 'marco_fixo' ? 'Garantia (Marco Fixo)' : 'Desgaste (Odo Real)' }}
                </span>
                <span
                  v-if="item.reducaoSeveraAtiva"
                  class="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-extrabold"
                >
                  ▲ -50% Severo
                </span>
              </div>
              <h3 class="text-sm font-extrabold text-slate-50">
                {{ item.plan.nome }}
              </h3>
              <p class="text-xs text-slate-300 leading-relaxed">
                {{ item.reason }}
              </p>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
            <div class="rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2">
              <span class="text-slate-500 block">Alvo Odômetro</span>
              <strong class="text-slate-100">
                {{ item.nextMarcoKm !== null ? `${item.nextMarcoKm.toLocaleString('pt-BR')} km` : '—' }}
              </strong>
              <span
                v-if="item.janelaKmMin !== null && item.janelaKmMax !== null"
                class="block text-[10px] text-slate-400"
              >
                Janela: {{ item.janelaKmMin.toLocaleString('pt-BR') }}–{{ item.janelaKmMax.toLocaleString('pt-BR') }} km
              </span>
            </div>

            <div class="rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2">
              <span class="text-slate-500 block">Alvo Prazo</span>
              <strong class="text-slate-100">
                {{ formatIsoDateBr(item.proximaDataIso) }}
              </strong>
              <span
                v-if="item.janelaDataMinIso && item.janelaDataMaxIso"
                class="block text-[10px] text-slate-400"
              >
                Margem: {{ formatIsoDateBr(item.janelaDataMinIso) }}–{{ formatIsoDateBr(item.janelaDataMaxIso) }}
              </span>
            </div>
          </div>

          <p v-if="item.plan.especificacao" class="text-[11px] text-slate-400 leading-relaxed">
            {{ item.plan.especificacao }}
          </p>

          <div class="flex items-center justify-between gap-2 pt-0.5">
            <span class="text-[11px] text-slate-400 truncate tabular-nums">
              <template v-if="item.lastExecution">
                Último: {{ formatIsoDateBr(item.lastExecution.data_realizacao) }} ({{ item.lastExecution.odo_km.toLocaleString('pt-BR') }} km)
              </template>
              <template v-else>
                Nenhuma execução registrada
              </template>
            </span>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-10 px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/60 hover:bg-cyan-500/25 text-cyan-200 text-xs font-extrabold shrink-0 transition disabled:opacity-45"
              @click="openNewEntry(item)"
            >
              Registrar agora
            </button>
          </div>
        </li>
      </ul>
    </section>

    <!-- SUB-ABA 2: HISTÓRICO -->
    <section v-else-if="subTab === 'historico'" class="space-y-2.5">
      <div
        v-if="maintenances.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
      >
        Nenhuma revisão ou manutenção registrada para {{ vehicle.apelido }} ainda.
      </div>

      <ul v-else class="space-y-2.5">
        <li
          v-for="entry in maintenances"
          :key="entry.id"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] font-semibold text-slate-400 tabular-nums">
                  {{ formatIsoDateBr(entry.data_realizacao) }} · {{ entry.odo_km.toLocaleString('pt-BR') }} km
                </span>
                <span
                  v-if="entry.garantia_carimbada"
                  class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-extrabold"
                >
                  Garantia Carimbada
                </span>
              </div>
              <h3 class="text-sm font-extrabold text-slate-50">
                {{ entry.titulo }}
              </h3>
              <p class="text-[11px] text-slate-400">
                {{ getMaintenanceTypeLabel(entry.tipo) }} · {{ getMaintenanceCategoryLabel(entry.categoria) }}
                <span v-if="entry.marco_km"> · Marco {{ entry.marco_km.toLocaleString('pt-BR') }} km</span>
                <span v-if="entry.oficina_nome"> · {{ entry.oficina_nome }}</span>
              </p>
            </div>

            <span class="text-sm font-extrabold text-cyan-300 tabular-nums shrink-0">
              {{ currencyFormatter.format(Number(entry.valor_total) || 0) }}
            </span>
          </div>

          <p v-if="entry.observacoes" class="text-xs text-slate-300 leading-relaxed">
            {{ entry.observacoes }}
          </p>

          <div
            v-if="confirmDeleteEntryId === entry.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2"
          >
            <p class="text-xs text-red-200 font-semibold">
              Excluir "{{ entry.titulo }}" e seu comprovante?
            </p>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                @click="confirmDeleteEntryId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingEntryId === entry.id"
                class="min-h-10 rounded-lg bg-red-500 text-slate-950 text-xs font-extrabold"
                @click="handleDeleteEntry(entry)"
              >
                {{ deletingEntryId === entry.id ? 'Excluindo...' : 'Confirmar' }}
              </button>
            </div>
          </div>

          <div v-else class="flex items-center justify-between gap-2 pt-0.5">
            <div>
              <button
                v-if="entry.comprovante_url"
                type="button"
                :disabled="openingReceiptId === entry.id"
                class="min-h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5"
                @click="handleOpenReceipt(entry)"
              >
                <LoaderCircle v-if="openingReceiptId === entry.id" class="w-3.5 h-3.5 animate-spin" />
                <FileText v-else class="w-3.5 h-3.5" />
                Comprovante
              </button>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="min-h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                @click="openEditEntry(entry)"
              >
                <Pencil class="w-3.5 h-3.5" />
                Editar
              </button>
              <button
                type="button"
                class="min-h-9 px-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 inline-flex items-center justify-center"
                aria-label="Excluir manutenção"
                @click="confirmDeleteEntryId = entry.id"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <!-- SUB-ABA 3: CONFIGURAR PLANO -->
    <section v-else class="space-y-3">
      <div class="flex gap-2">
        <button
          type="button"
          :disabled="!isOnline"
          class="flex-1 min-h-11 px-3 rounded-xl bg-slate-900 border border-dashed border-slate-700 hover:border-cyan-400 text-cyan-300 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
          @click="openNewPlan"
        >
          <Plus class="w-4 h-4" />
          Nova Regra no Plano
        </button>

        <button
          v-if="plans.length === 0"
          type="button"
          :disabled="applyingPreset || !isOnline"
          class="min-h-11 px-3 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 disabled:opacity-45"
          @click="handleLoadPreset"
        >
          <Sparkles class="w-3.5 h-3.5" />
          Plano padrão
        </button>
      </div>

      <ul v-if="plans.length > 0" class="space-y-2.5">
        <li
          v-for="plan in plans"
          :key="plan.id"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2"
          :class="!plan.ativo ? 'opacity-60' : ''"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-0.5">
              <p class="text-sm font-extrabold text-slate-100">{{ plan.nome }}</p>
              <p class="text-[11px] text-slate-400">
                {{ plan.tipo_regra === 'marco_fixo' ? 'Marco Fixo' : 'Odômetro Real' }}
                <span v-if="plan.intervalo_km"> · {{ plan.intervalo_km.toLocaleString('pt-BR') }} km</span>
                <span v-if="plan.intervalo_meses"> · {{ plan.intervalo_meses }} mês(es)</span>
                <span v-if="plan.severo_reduz_metade" class="text-amber-300"> · ▲ -50% severo</span>
              </p>
              <p v-if="plan.especificacao" class="text-[11px] text-slate-500">
                {{ plan.especificacao }}
              </p>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                class="min-h-9 px-2.5 rounded-lg border text-[11px] font-bold"
                :class="
                  plan.ativo
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                "
                @click="handleTogglePlanActive(plan)"
              >
                {{ plan.ativo ? 'Ativo' : 'Pausado' }}
              </button>
              <button
                type="button"
                class="min-h-9 min-w-9 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 flex items-center justify-center"
                aria-label="Editar regra"
                @click="openEditPlan(plan)"
              >
                <Pencil class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="min-h-9 min-w-9 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 flex items-center justify-center"
                aria-label="Excluir regra"
                @click="confirmDeletePlanId = confirmDeletePlanId === plan.id ? null : plan.id"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            v-if="confirmDeletePlanId === plan.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-2.5 flex items-center justify-between gap-2"
          >
            <span class="text-[11px] text-red-200 font-semibold">Excluir esta regra?</span>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded bg-slate-900 text-[11px] font-bold text-slate-200"
                @click="confirmDeletePlanId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingPlanId === plan.id"
                class="px-2.5 py-1 rounded bg-red-500 text-[11px] font-extrabold text-slate-950"
                @click="handleDeletePlan(plan)"
              >
                {{ deletingPlanId === plan.id ? '...' : 'Excluir' }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <MaintenanceEntryModal
      v-model="showEntryModal"
      :vehicle-id="vehicle.id"
      :plans="plans"
      :current-odo-km="currentOdoKm"
      :editing-entry="editingEntry"
      :prefill="entryPrefill"
      :is-online="isOnline"
      @saved="feedbackMsg = $event"
    />

    <MaintenancePlanModal
      v-model="showPlanModal"
      :vehicle-id="vehicle.id"
      :editing-plan="editingPlan"
      :is-online="isOnline"
      @saved="feedbackMsg = $event"
    />
  </div>
</template>

