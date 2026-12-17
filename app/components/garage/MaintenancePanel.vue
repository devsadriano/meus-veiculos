<script setup lang="ts">
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CircleDot,
  Cog,
  FileText,
  LoaderCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Settings,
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
import RoutineModal from '~/components/garage/RoutineModal.vue'
import VehicleComponentModal from '~/components/garage/VehicleComponentModal.vue'
import VehicleDocumentModal from '~/components/garage/VehicleDocumentModal.vue'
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
import {
  evaluateAllVehicleRoutines,
  type VehicleRoutineRecord,
} from '~/utils/routineAlerts'
import {
  buildUnifiedGarageAlerts,
  computeRetiredComponentStats,
  evaluateVehicleComponent,
  evaluateVehicleDocument,
  getComponentPositionLabel,
  getComponentTypeLabel,
  getDocumentTypeLabel,
  type UnifiedAlertSource,
  type VehicleComponentRecord,
  type VehicleComponentType,
  type VehicleDocumentRecord,
} from '~/utils/vehicleLifecycle'

const props = defineProps<{
  vehicle: Tables<'veiculos'>
  isOnline: boolean
}>()

const { updateVehicle } = useActiveVehicle()
const { combinedEntries, fetchEntries } = useFuelStats()
const {
  plans,
  maintenances,
  loading: loadingMaint,
  error: maintError,
  fetchMaintenance,
  applyDefaultMaintenancePlan,
  updatePlan,
  deletePlan,
  deleteMaintenance,
  getReceiptUrl,
} = useMaintenance()
const {
  components,
  documents,
  loading: loadingLifecycle,
  error: lifecycleError,
  fetchLifecycle,
  deleteComponent,
  deleteDocument,
} = useVehicleLifecycle()
const {
  routines,
  loading: loadingRoutines,
  error: routinesError,
  fetchRoutines,
  applyDefaultRoutines,
  markRoutineCheckedToday,
  updateRoutine,
  deleteRoutine,
} = useVehicleRoutines()

const route = useRoute()

type PanelTab = 'resumo' | 'rotinas' | 'pneus' | 'pecas' | 'garantia' | 'docs' | 'historico'

const VALID_SUB_TABS: readonly PanelTab[] = [
  'resumo',
  'rotinas',
  'pneus',
  'pecas',
  'garantia',
  'docs',
  'historico',
]

function resolveSubTabFromQuery(raw: unknown): PanelTab {
  if (typeof raw === 'string' && (VALID_SUB_TABS as readonly string[]).includes(raw)) {
    return raw as PanelTab
  }
  return 'resumo'
}

const subTab = ref<PanelTab>(resolveSubTabFromQuery(route.query.sub))

watch(
  () => route.query.sub,
  (nextSub) => {
    if (typeof nextSub === 'string') {
      subTab.value = resolveSubTabFromQuery(nextSub)
    }
  },
)

const showPlanRulesEditor = ref(false)
const applyingPreset = ref(false)
const applyingRoutinePreset = ref(false)
const checkingRoutineId = ref<string | null>(null)
const togglingSevere = ref(false)
const feedbackMsg = ref<string | null>(null)
const actionError = ref<string | null>(null)

const showEntryModal = ref(false)
const editingEntry = ref<MaintenanceRecord | null>(null)
const entryPrefill = ref<MaintenanceEntryPrefill | null>(null)

const showPlanModal = ref(false)
const editingPlan = ref<MaintenancePlanRecord | null>(null)

const showRoutineModal = ref(false)
const editingRoutine = ref<VehicleRoutineRecord | null>(null)

const showComponentModal = ref(false)
const componentModalMode = ref<'create' | 'edit' | 'replace'>('create')
const targetComponent = ref<VehicleComponentRecord | null>(null)
const defaultComponentType = ref<VehicleComponentType>('pneu')

const showDocModal = ref(false)
const editingDoc = ref<VehicleDocumentRecord | null>(null)

const confirmDeleteEntryId = ref<string | null>(null)
const deletingEntryId = ref<string | null>(null)
const confirmDeletePlanId = ref<string | null>(null)
const deletingPlanId = ref<string | null>(null)
const confirmDeleteRoutineId = ref<string | null>(null)
const deletingRoutineId = ref<string | null>(null)
const confirmDeleteCompId = ref<string | null>(null)
const deletingCompId = ref<string | null>(null)
const confirmDeleteDocId = ref<string | null>(null)
const deletingDocId = ref<string | null>(null)
const openingReceiptId = ref<string | null>(null)

watch(
  () => props.vehicle.id,
  async (vid) => {
    confirmDeleteEntryId.value = null
    confirmDeletePlanId.value = null
    confirmDeleteRoutineId.value = null
    confirmDeleteCompId.value = null
    confirmDeleteDocId.value = null
    actionError.value = null
    if (vid) {
      await Promise.all([
        fetchMaintenance(vid, true),
        fetchLifecycle(vid, true),
        fetchRoutines(vid, true),
        fetchEntries(vid),
      ])
    }
  },
  { immediate: true },
)

const currentOdoKm = computed(() => {
  const fuelOdos = combinedEntries.value
    .filter((e) => e.veiculo_id === props.vehicle.id)
    .map((e) => e.odo_km)
  const maintOdos = maintenances.value.map((m) => m.odo_km)
  const compOdos = components.value.flatMap((c) => [c.odo_instalacao, c.odo_remocao])
  return computeCurrentVehicleOdometer(fuelOdos, [...maintOdos, ...compOdos])
})

const latestBatteryVolts = computed<number | null>(() => {
  const withVolts = combinedEntries.value
    .filter((e) => e.veiculo_id === props.vehicle.id && e.bateria_volts !== null)
    .slice()
    .sort((a, b) => b.data_hora.localeCompare(a.data_hora))
  const val = withVolts[0]?.bateria_volts
  return val !== null && val !== undefined && Number.isFinite(Number(val)) ? Number(val) : null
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

const activeTires = computed(() => {
  return components.value
    .filter((c) => c.status === 'ativo' && c.tipo_componente === 'pneu')
    .map((c) => evaluateVehicleComponent(c, props.vehicle, currentOdoKm.value))
})

const retiredTires = computed(() => {
  return components.value
    .filter((c) => c.status === 'substituido' && c.tipo_componente === 'pneu')
    .map((c) => ({
      component: c,
      stats: computeRetiredComponentStats(c),
    }))
})

const activeOtherParts = computed(() => {
  return components.value
    .filter((c) => c.status === 'ativo' && c.tipo_componente !== 'pneu')
    .map((c) =>
      evaluateVehicleComponent(c, props.vehicle, currentOdoKm.value, {
        latestBatteryVolts: latestBatteryVolts.value,
      }),
    )
})

const retiredOtherParts = computed(() => {
  return components.value
    .filter((c) => c.status === 'substituido' && c.tipo_componente !== 'pneu')
    .map((c) => ({
      component: c,
      stats: computeRetiredComponentStats(c),
    }))
})

const evaluatedDocs = computed(() => {
  return documents.value.map((d) => evaluateVehicleDocument(d))
})

const evaluatedRoutines = computed(() => {
  return evaluateAllVehicleRoutines(routines.value)
})

const inactiveRoutines = computed(() => routines.value.filter((r) => !r.ativo))

const unifiedAlerts = computed(() => {
  return buildUnifiedGarageAlerts(
    evaluatedPlans.value,
    [...activeTires.value, ...activeOtherParts.value],
    evaluatedDocs.value,
    evaluatedRoutines.value,
  )
})

const urgentAlerts = computed(() => {
  return unifiedAlerts.value.filter((a) => a.status === 'vencido' || a.status === 'atencao')
})

const vencidosCount = computed(() => unifiedAlerts.value.filter((a) => a.status === 'vencido').length)
const atencaoCount = computed(() => unifiedAlerts.value.filter((a) => a.status === 'atencao').length)
const topAlert = computed(() => urgentAlerts.value[0] ?? unifiedAlerts.value[0] ?? null)

const tireAlertCount = computed(
  () => activeTires.value.filter((t) => t.status === 'vencido' || t.status === 'atencao').length,
)
const partsAlertCount = computed(
  () =>
    activeOtherParts.value.filter((p) => p.status === 'vencido' || p.status === 'atencao').length,
)
const docsAlertCount = computed(
  () => evaluatedDocs.value.filter((d) => d.status === 'vencido' || d.status === 'atencao').length,
)
const warrantyAlertCount = computed(
  () => evaluatedPlans.value.filter((p) => p.status === 'vencido' || p.status === 'atencao').length,
)
const routinesAlertCount = computed(
  () => evaluatedRoutines.value.filter((r) => r.status === 'vencido' || r.status === 'atencao').length,
)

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
    default:
      return 'border-slate-800'
  }
}

function getBarColorClass(status: string): string {
  switch (status) {
    case 'vencido':
      return 'bg-red-400'
    case 'atencao':
      return 'bg-amber-400'
    default:
      return 'bg-emerald-400'
  }
}

function sanitizeTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

function goToAlertSource(source: UnifiedAlertSource) {
  if (source === 'rotina') {
    subTab.value = 'rotinas'
  } else if (source === 'pneu') {
    subTab.value = 'pneus'
  } else if (source === 'peca') {
    subTab.value = 'pecas'
  } else if (source === 'documento') {
    subTab.value = 'docs'
  } else {
    subTab.value = 'garantia'
  }
}

async function handleLoadDefaultRoutines() {
  if (!props.isOnline || applyingRoutinePreset.value) {
    return
  }
  applyingRoutinePreset.value = true
  actionError.value = null
  try {
    await applyDefaultRoutines(props.vehicle)
    feedbackMsg.value = `Rotinas recomendadas ativadas para ${props.vehicle.apelido}.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao carregar rotinas recomendadas.'
  } finally {
    applyingRoutinePreset.value = false
  }
}

async function handleMarkRoutineCheckedToday(routine: VehicleRoutineRecord) {
  if (!props.isOnline || checkingRoutineId.value) {
    return
  }
  checkingRoutineId.value = routine.id
  actionError.value = null
  try {
    await markRoutineCheckedToday(routine.id, props.vehicle.id)
    feedbackMsg.value = `"${routine.titulo}" marcada como verificada hoje! Próxima em ${routine.intervalo_dias} dia(s).`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao registrar verificação.'
  } finally {
    checkingRoutineId.value = null
  }
}

function openNewRoutine() {
  editingRoutine.value = null
  showRoutineModal.value = true
}

function openEditRoutine(routine: VehicleRoutineRecord) {
  editingRoutine.value = routine
  showRoutineModal.value = true
}

async function handleToggleRoutinePush(routine: VehicleRoutineRecord) {
  if (!props.isOnline) {
    return
  }
  actionError.value = null
  try {
    await updateRoutine(routine.id, props.vehicle.id, { notificar_push: !routine.notificar_push })
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar notificação da rotina.'
  }
}

async function handleToggleRoutineActive(routine: VehicleRoutineRecord) {
  if (!props.isOnline) {
    return
  }
  actionError.value = null
  try {
    await updateRoutine(routine.id, props.vehicle.id, { ativo: !routine.ativo })
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar rotina.'
  }
}

async function handleDeleteRoutine(routine: VehicleRoutineRecord) {
  deletingRoutineId.value = routine.id
  actionError.value = null
  try {
    await deleteRoutine(routine)
    confirmDeleteRoutineId.value = null
    feedbackMsg.value = `Rotina "${routine.titulo}" removida.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao excluir rotina.'
  } finally {
    deletingRoutineId.value = null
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

function openCreateComponent(type: VehicleComponentType) {
  componentModalMode.value = 'create'
  targetComponent.value = null
  defaultComponentType.value = type
  showComponentModal.value = true
}

function openEditComponent(comp: VehicleComponentRecord) {
  componentModalMode.value = 'edit'
  targetComponent.value = comp
  showComponentModal.value = true
}

function openReplaceComponent(comp: VehicleComponentRecord) {
  componentModalMode.value = 'replace'
  targetComponent.value = comp
  showComponentModal.value = true
}

function openCreateDoc() {
  editingDoc.value = null
  showDocModal.value = true
}

function openEditDoc(doc: VehicleDocumentRecord) {
  editingDoc.value = doc
  showDocModal.value = true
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

async function handleDeleteComponent(comp: VehicleComponentRecord) {
  deletingCompId.value = comp.id
  actionError.value = null
  try {
    await deleteComponent(comp)
    confirmDeleteCompId.value = null
    feedbackMsg.value = `${comp.marca} removido.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao remover componente.'
  } finally {
    deletingCompId.value = null
  }
}

async function handleDeleteDoc(doc: VehicleDocumentRecord) {
  deletingDocId.value = doc.id
  actionError.value = null
  try {
    await deleteDocument(doc)
    confirmDeleteDocId.value = null
    feedbackMsg.value = `Documento "${doc.titulo}" excluído.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao excluir documento.'
  } finally {
    deletingDocId.value = null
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
      v-if="actionError || maintError || lifecycleError || routinesError"
      class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
      role="alert"
    >
      <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
      <span>{{ actionError || maintError || lifecycleError || routinesError }}</span>
    </div>

    <!-- 4 KPIs CONSOLIDADOS (Garantia + Pneus + Peças + Docs) -->
    <section class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3 tabular-nums">
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Odômetro Atual
        </span>
        <p class="mt-0.5 text-lg font-extrabold text-slate-50">
          {{ currentOdoKm !== null ? `${currentOdoKm.toLocaleString('pt-BR')} km` : '—' }}
        </p>
        <span class="text-[11px] text-slate-500">Unificado no veículo</span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Saúde Geral
        </span>
        <p
          class="mt-0.5 text-lg font-extrabold"
          :class="
            vencidosCount > 0
              ? 'text-red-300'
              : atencaoCount > 0
                ? 'text-amber-300'
                : 'text-emerald-300'
          "
        >
          {{
            vencidosCount > 0
              ? `${vencidosCount} vencido(s)`
              : atencaoCount > 0
                ? `${atencaoCount} atenção`
                : unifiedAlerts.length > 0
                  ? 'Tudo em dia'
                  : 'Sem itens'
          }}
        </p>
        <span class="text-[11px] text-slate-500">
          {{ unifiedAlerts.length }} item(ns) monitorado(s)
        </span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Mais Urgente
        </span>
        <p class="mt-0.5 text-sm font-extrabold text-cyan-300 truncate">
          {{ topAlert?.title ?? '—' }}
        </p>
        <span class="text-[11px] text-slate-400 truncate block">
          {{ topAlert ? `${topAlert.sourceLabel} · ${topAlert.statusLabel}` : 'Cadastre planos ou pneus' }}
        </span>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Manutenções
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

    <!-- Barra rápida: Modo Severo + Ação principal -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-4">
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
          Uso Severo (-50%): {{ vehicle.modo_uso_severo ? 'ATIVADO' : 'Desativado' }}
        </button>

        <span
          v-if="vehicle.data_entrega || vehicle.data_emissao_nf"
          class="text-[11px] text-slate-400 flex items-center gap-1"
        >
          <Calendar class="w-3.5 h-3.5 text-cyan-400" />
          Entrega/NF: {{ formatIsoDateBr(vehicle.data_entrega || vehicle.data_emissao_nf) }}
        </span>
      </div>

      <button
        type="button"
        :disabled="!isOnline"
        class="w-full lg:w-auto min-h-12 px-4 lg:px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition shrink-0 disabled:opacity-45"
        @click="openNewEntry()"
      >
        <Plus class="w-4 h-4" />
        Registrar Revisão / Serviço
      </button>
    </section>

    <!-- Navegação limpa flex-wrap (1 linha no desktop) -->
    <div class="flex flex-wrap lg:flex-nowrap gap-1.5 p-1.5 rounded-2xl bg-slate-900 border border-slate-800">
      <button
        type="button"
        class="flex-1 min-w-[23%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'resumo' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'resumo'"
      >
        <span>Resumo</span>
        <span
          v-if="urgentAlerts.length > 0"
          class="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none"
          :class="subTab === 'resumo' ? 'bg-slate-950 text-amber-300' : 'bg-amber-400 text-slate-950'"
        >
          {{ urgentAlerts.length }}
        </span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[23%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'rotinas' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'rotinas'"
      >
        <span>Rotinas ({{ evaluatedRoutines.length }})</span>
        <span
          v-if="routinesAlertCount > 0"
          class="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none"
          :class="subTab === 'rotinas' ? 'bg-slate-950 text-amber-300' : 'bg-amber-400 text-slate-950'"
        >
          {{ routinesAlertCount }}
        </span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[23%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'pneus' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'pneus'"
      >
        <span>Pneus ({{ activeTires.length }})</span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[23%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'pecas' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'pecas'"
      >
        <span>Peças ({{ activeOtherParts.length }})</span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[30%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'garantia' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'garantia'"
      >
        <span>Garantia ({{ evaluatedPlans.length }})</span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[30%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'docs' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'docs'"
      >
        <span>Docs ({{ evaluatedDocs.length }})</span>
      </button>

      <button
        type="button"
        class="flex-1 min-w-[30%] lg:min-w-0 min-h-10 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
        :class="subTab === 'historico' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
        @click="subTab = 'historico'"
      >
        <span>Histórico ({{ maintenances.length }})</span>
      </button>
    </div>

    <div
      v-if="(loadingMaint || loadingLifecycle || loadingRoutines) && plans.length === 0 && components.length === 0 && routines.length === 0"
      class="py-8 flex justify-center"
    >
      <LoaderCircle class="w-6 h-6 text-cyan-400 animate-spin" />
    </div>

    <!-- ABA 1: RESUMO CONSOLIDADO -->
    <section v-else-if="subTab === 'resumo'" class="space-y-3.5">
      <!-- Alertas urgentes unificados -->
      <div v-if="urgentAlerts.length > 0" class="space-y-2">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300 px-1">
          Requer Atenção ({{ urgentAlerts.length }})
        </h3>
        <div class="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
          <div
            v-for="alert in urgentAlerts"
            :key="alert.id"
            class="rounded-2xl bg-slate-900 border p-3.5 flex items-center justify-between gap-3"
            :class="getCardBorderClass(alert.status)"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase"
                  :class="getStatusBadgeClass(alert.status)"
                >
                  {{ alert.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300">
                  {{ alert.sourceLabel }}
                </span>
              </div>
              <p class="text-sm font-extrabold text-slate-50 truncate">{{ alert.title }}</p>
              <p class="text-xs text-slate-300 leading-relaxed">{{ alert.reason }}</p>
            </div>

            <button
              type="button"
              class="min-h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold shrink-0"
              @click="goToAlertSource(alert.source)"
            >
              Ver
            </button>
          </div>
        </div>
      </div>

      <div
        v-else-if="unifiedAlerts.length > 0"
        class="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-3.5 flex items-center gap-3 text-xs text-emerald-200"
      >
        <CheckCircle2 class="w-5 h-5 text-emerald-300 shrink-0" />
        <span>Todos os marcos de garantia, pneus, componentes e documentos estão em dia.</span>
      </div>

      <!-- 4 Cards-resumo por módulo -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3">
        <button
          type="button"
          class="text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-3.5 space-y-1.5 transition"
          @click="subTab = 'pneus'"
        >
          <div class="flex items-center justify-between">
            <CircleDot class="w-5 h-5 text-cyan-400" />
            <span
              v-if="tireAlertCount > 0"
              class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold"
            >
              {{ tireAlertCount }} alerta
            </span>
          </div>
          <p class="text-sm font-extrabold text-slate-50">Pneus</p>
          <p class="text-[11px] text-slate-400">
            {{ activeTires.length }} ativo(s) · {{ retiredTires.length }} trocado(s)
          </p>
        </button>

        <button
          type="button"
          class="text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-3.5 space-y-1.5 transition"
          @click="subTab = 'pecas'"
        >
          <div class="flex items-center justify-between">
            <Cog class="w-5 h-5 text-amber-400" />
            <span
              v-if="partsAlertCount > 0"
              class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold"
            >
              {{ partsAlertCount }} alerta
            </span>
          </div>
          <p class="text-sm font-extrabold text-slate-50">Bateria &amp; Peças</p>
          <p class="text-[11px] text-slate-400">
            {{ activeOtherParts.length }} monitorada(s)
            <span v-if="latestBatteryVolts !== null"> · {{ latestBatteryVolts.toFixed(1).replace('.', ',') }}V</span>
          </p>
        </button>

        <button
          type="button"
          class="text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-3.5 space-y-1.5 transition"
          @click="subTab = 'garantia'"
        >
          <div class="flex items-center justify-between">
            <Wrench class="w-5 h-5 text-emerald-400" />
            <span
              v-if="warrantyAlertCount > 0"
              class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold"
            >
              {{ warrantyAlertCount }} alerta
            </span>
          </div>
          <p class="text-sm font-extrabold text-slate-50">Garantia &amp; Plano</p>
          <p class="text-[11px] text-slate-400">
            {{ evaluatedPlans.length }} regra(s) ativa(s)
          </p>
        </button>

        <button
          type="button"
          class="text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-3.5 space-y-1.5 transition"
          @click="subTab = 'docs'"
        >
          <div class="flex items-center justify-between">
            <ShieldCheck class="w-5 h-5 text-sky-400" />
            <span
              v-if="docsAlertCount > 0"
              class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold"
            >
              {{ docsAlertCount }} alerta
            </span>
          </div>
          <p class="text-sm font-extrabold text-slate-50">Seguro &amp; Docs</p>
          <p class="text-[11px] text-slate-400">
            {{ evaluatedDocs.length }} cadastro(s) offline
          </p>
        </button>
      </div>

      <div
        v-if="plans.length === 0"
        class="rounded-2xl bg-slate-900 border border-amber-500/40 p-4 space-y-2.5"
      >
        <p class="text-xs text-amber-200 font-bold">
          Ative o plano de revisões e fluidos em 1 toque para {{ vehicle.apelido }}:
        </p>
        <button
          type="button"
          :disabled="applyingPreset || !isOnline"
          class="w-full min-h-11 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition disabled:opacity-45"
          @click="handleLoadPreset"
        >
          <LoaderCircle v-if="applyingPreset" class="w-4 h-4 animate-spin" />
          <Sparkles v-else class="w-4 h-4" />
          {{ applyingPreset ? 'Carregando...' : presetButtonLabel }}
        </button>
      </div>

      <div
        v-if="routines.length === 0"
        class="rounded-2xl bg-slate-900 border border-cyan-500/40 p-4 space-y-2.5"
      >
        <p class="text-xs text-cyan-200 font-bold">
          Ative alertas de rotina (calibragem, água/arrefecimento, corrente/óleo a cada 15 dias) para {{ vehicle.apelido }}:
        </p>
        <button
          type="button"
          :disabled="applyingRoutinePreset || !isOnline"
          class="w-full min-h-11 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition disabled:opacity-45"
          @click="handleLoadDefaultRoutines"
        >
          <LoaderCircle v-if="applyingRoutinePreset" class="w-4 h-4 animate-spin" />
          <Bell v-else class="w-4 h-4" />
          {{ applyingRoutinePreset ? 'Ativando...' : 'Ativar Rotinas Recomendadas (15d / 30d)' }}
        </button>
      </div>
    </section>

    <!-- ABA: ROTINAS PERIÓDICAS (Calibragem, Água, Corrente, Nível de Óleo) -->
    <section v-else-if="subTab === 'rotinas'" class="space-y-3.5">
      <div class="flex gap-2">
        <button
          type="button"
          :disabled="!isOnline"
          class="flex-1 min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-45"
          @click="openNewRoutine()"
        >
          <Plus class="w-4 h-4" />
          Nova Rotina
        </button>

        <button
          v-if="routines.length === 0"
          type="button"
          :disabled="applyingRoutinePreset || !isOnline"
          class="min-h-12 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45"
          @click="handleLoadDefaultRoutines"
        >
          <LoaderCircle v-if="applyingRoutinePreset" class="w-4 h-4 animate-spin" />
          <Sparkles v-else class="w-4 h-4" />
          Recomendadas
        </button>
      </div>

      <div
        v-if="routines.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-2"
      >
        <Bell class="w-7 h-7 text-cyan-400 mx-auto" />
        <p class="text-sm font-bold text-slate-100">Nenhuma rotina periódica configurada</p>
        <p class="text-xs text-slate-400 leading-relaxed">
          Crie lembretes de calibragem de pneus, nível de água/arrefecimento e corrente com o intervalo de dias que preferir.
        </p>
        <button
          type="button"
          :disabled="applyingRoutinePreset || !isOnline"
          class="mt-2 min-h-11 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-2 disabled:opacity-45"
          @click="handleLoadDefaultRoutines"
        >
          <LoaderCircle v-if="applyingRoutinePreset" class="w-4 h-4 animate-spin" />
          <Sparkles v-else class="w-4 h-4" />
          {{ applyingRoutinePreset ? 'Carregando...' : 'Carregar Rotinas Recomendadas' }}
        </button>
      </div>

      <ul v-if="evaluatedRoutines.length > 0" class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
        <li
          v-for="item in evaluatedRoutines"
          :key="item.routine.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase"
                  :class="getStatusBadgeClass(item.status)"
                >
                  {{ item.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-bold text-cyan-300 tabular-nums">
                  A cada {{ item.routine.intervalo_dias }}d
                </span>
                <span
                  v-if="item.routine.intervalo_recomendado_dias && item.routine.intervalo_dias !== item.routine.intervalo_recomendado_dias"
                  class="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-400 tabular-nums"
                >
                  Rec.: {{ item.routine.intervalo_recomendado_dias }}d
                </span>
              </div>
              <p class="text-sm font-extrabold text-slate-50">{{ item.routine.titulo }}</p>
              <p class="text-xs text-slate-300 leading-relaxed">{{ item.reason }}</p>
              <p v-if="item.routine.descricao" class="text-[11px] text-slate-400">
                {{ item.routine.descricao }}
              </p>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-[11px] text-slate-400 bg-slate-950 rounded-xl p-2.5 border border-slate-800/80 tabular-nums">
            <div>
              <span class="block text-[10px] uppercase text-slate-500">Última verificação</span>
              <span class="font-bold text-slate-200">{{ formatIsoDateBr(item.routine.ultima_verificacao_em) }}</span>
            </div>
            <div>
              <span class="block text-[10px] uppercase text-slate-500">Próxima prevista</span>
              <span class="font-bold text-slate-200">{{ formatIsoDateBr(item.proximaDataIso) }}</span>
            </div>
          </div>

          <div
            v-if="confirmDeleteRoutineId === item.routine.id"
            class="rounded-xl bg-red-500/10 border border-red-500/40 p-2.5 space-y-2"
          >
            <p class="text-xs text-red-200 font-semibold">Remover "{{ item.routine.titulo }}"?</p>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 font-bold"
                @click="confirmDeleteRoutineId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingRoutineId === item.routine.id"
                class="min-h-10 rounded-lg bg-red-500 text-slate-950 text-xs font-extrabold"
                @click="handleDeleteRoutine(item.routine)"
              >
                Confirmar
              </button>
            </div>
          </div>

          <div v-else class="flex items-center gap-2">
            <button
              type="button"
              :disabled="!isOnline || checkingRoutineId === item.routine.id"
              class="flex-1 min-h-12 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition disabled:opacity-45"
              @click="handleMarkRoutineCheckedToday(item.routine)"
            >
              <LoaderCircle v-if="checkingRoutineId === item.routine.id" class="w-4 h-4 animate-spin" />
              <Check v-else class="w-4 h-4" />
              Verificado hoje
            </button>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-12 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1 transition"
              :class="
                item.routine.notificar_push
                  ? 'bg-cyan-500/10 border-cyan-400/40 text-cyan-300'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
              "
              :title="item.routine.notificar_push ? 'Push ativo' : 'Push silenciado'"
              @click="handleToggleRoutinePush(item.routine)"
            >
              <Bell class="w-4 h-4" />
            </button>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-12 px-3 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center justify-center"
              aria-label="Personalizar rotina"
              @click="openEditRoutine(item.routine)"
            >
              <Pencil class="w-4 h-4" />
            </button>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-12 px-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 inline-flex items-center justify-center"
              aria-label="Excluir rotina"
              @click="confirmDeleteRoutineId = item.routine.id"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </li>
      </ul>

      <div v-if="inactiveRoutines.length > 0" class="space-y-2 pt-2">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
          Rotinas pausadas ({{ inactiveRoutines.length }})
        </h3>
        <div
          v-for="r in inactiveRoutines"
          :key="r.id"
          class="rounded-2xl bg-slate-900/70 border border-slate-800 p-3 flex items-center justify-between gap-2"
        >
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-300 truncate">{{ r.titulo }}</p>
            <p class="text-[11px] text-slate-500">A cada {{ r.intervalo_dias }}d · Pausada</p>
          </div>
          <button
            type="button"
            :disabled="!isOnline"
            class="min-h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300 text-xs font-bold shrink-0"
            @click="handleToggleRoutineActive(r)"
          >
            Reativar
          </button>
        </div>
      </div>
    </section>

    <!-- ABA 2: PNEUS (Vida útil, DOT, TWI e comparativo de marcas) -->
    <section v-else-if="subTab === 'pneus'" class="space-y-3.5">
      <button
        type="button"
        :disabled="!isOnline"
        class="w-full lg:w-auto min-h-12 px-4 lg:px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        @click="openCreateComponent('pneu')"
      >
        <Plus class="w-4 h-4" />
        Cadastrar Pneu (Dianteiro / Traseiro / Jogo)
      </button>

      <div
        v-if="activeTires.length === 0 && retiredTires.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-1.5"
      >
        <CircleDot class="w-7 h-7 text-cyan-400 mx-auto" />
        <p class="text-sm font-bold text-slate-100">Nenhum pneu cadastrado ainda</p>
        <p class="text-xs text-slate-400">
          Cadastre marca, medida, DOT e km de instalação para acompanhar vida útil, TWI e comparar marcas na troca.
        </p>
      </div>

      <ul v-if="activeTires.length > 0" class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
        <li
          v-for="item in activeTires"
          :key="item.component.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase"
                  :class="getStatusBadgeClass(item.status)"
                >
                  {{ item.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-bold text-cyan-300">
                  {{ getComponentPositionLabel(item.component.posicao) }}
                </span>
                <span
                  v-if="item.reducaoSeveraAtiva"
                  class="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-extrabold"
                >
                  -50% Severo
                </span>
              </div>
              <h3 class="text-sm font-extrabold text-slate-50">
                {{ item.component.marca }} {{ item.component.modelo || '' }}
              </h3>
              <p class="text-xs text-slate-300">{{ item.reason }}</p>
            </div>
          </div>

          <div v-if="item.percentualRestante !== null" class="space-y-1">
            <div class="flex justify-between text-[11px] tabular-nums text-slate-400">
              <span>Vida útil restante</span>
              <span class="font-bold text-slate-200">{{ item.percentualRestante }}%</span>
            </div>
            <div class="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="getBarColorClass(item.status)"
                :style="{ width: `${item.percentualRestante}%` }"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
            <div class="rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2">
              <span class="text-slate-500 block">Uso até agora</span>
              <strong class="text-slate-100">
                {{ item.kmRodados !== null ? `${item.kmRodados.toLocaleString('pt-BR')} km` : '—' }}
              </strong>
              <span class="block text-[10px] text-slate-400">
                Desde {{ item.component.odo_instalacao.toLocaleString('pt-BR') }} km ({{ formatIsoDateBr(item.component.data_instalacao) }})
              </span>
            </div>

            <div class="rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2">
              <span class="text-slate-500 block">Especificações</span>
              <strong class="text-slate-100 truncate block">
                {{ item.component.especificacao || 'Medida não inf.' }}
              </strong>
              <span class="block text-[10px] text-slate-400">
                <template v-if="item.component.sulco_atual_mm !== null">
                  Sulco {{ Number(item.component.sulco_atual_mm).toFixed(1).replace('.', ',') }} mm
                </template>
                <template v-else-if="item.dotFabricacaoIso">
                  DOT {{ item.component.dot_codigo }} · Vál. {{ formatIsoDateBr(item.dataValidadeIso) }}
                </template>
                <template v-else-if="item.dataValidadeIso">
                  Validade {{ formatIsoDateBr(item.dataValidadeIso) }}
                </template>
                <template v-else>—</template>
              </span>
            </div>
          </div>

          <div
            v-if="confirmDeleteCompId === item.component.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-2.5 flex items-center justify-between gap-2"
          >
            <span class="text-xs text-red-200 font-semibold">Remover este pneu?</span>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded bg-slate-900 text-xs font-bold text-slate-200"
                @click="confirmDeleteCompId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingCompId === item.component.id"
                class="px-2.5 py-1 rounded bg-red-500 text-xs font-extrabold text-slate-950"
                @click="handleDeleteComponent(item.component)"
              >
                Confirmar
              </button>
            </div>
          </div>

          <div v-else class="flex items-center justify-between gap-2 pt-0.5">
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                @click="openEditComponent(item.component)"
              >
                <Pencil class="w-3.5 h-3.5" />
                Editar
              </button>
              <button
                type="button"
                class="min-h-9 px-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300"
                aria-label="Excluir pneu"
                @click="confirmDeleteCompId = item.component.id"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-10 px-3 rounded-xl bg-amber-400/15 border border-amber-400/50 hover:bg-amber-400/25 text-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-45"
              @click="openReplaceComponent(item.component)"
            >
              <RefreshCw class="w-3.5 h-3.5" />
              Trocar pneu
            </button>
          </div>
        </li>
      </ul>

      <!-- Comparativo de durabilidade (Pneus anteriores) -->
      <div v-if="retiredTires.length > 0" class="space-y-2 pt-1">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
          Histórico &amp; Durabilidade de Pneus ({{ retiredTires.length }})
        </h3>
        <div class="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
          <div
            v-for="ret in retiredTires"
            :key="ret.component.id"
            class="rounded-2xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-1.5 tabular-nums"
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-sm font-bold text-slate-100">
                {{ ret.component.marca }} {{ ret.component.modelo || '' }}
                <span class="text-xs font-normal text-slate-400">
                  ({{ getComponentPositionLabel(ret.component.posicao) }})
                </span>
              </p>
              <button
                type="button"
                class="text-slate-500 hover:text-red-400 p-1"
                aria-label="Excluir histórico de pneu"
                @click="handleDeleteComponent(ret.component)"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
            <p class="text-xs font-extrabold text-emerald-300">
              Durou {{ ret.stats.kmDuracao !== null ? `${ret.stats.kmDuracao.toLocaleString('pt-BR')} km` : '—' }}
              <span v-if="ret.stats.mesesDuracao !== null">
                · {{ String(ret.stats.mesesDuracao).replace('.', ',') }} meses
              </span>
              <span v-if="ret.stats.custoPorKm !== null" class="text-cyan-300">
                · R$ {{ ret.stats.custoPorKm.toFixed(3).replace('.', ',') }}/km
              </span>
            </p>
            <p class="text-[11px] text-slate-400">
              {{ formatIsoDateBr(ret.component.data_instalacao) }} ({{ ret.component.odo_instalacao.toLocaleString('pt-BR') }} km)
              → {{ formatIsoDateBr(ret.component.data_remocao) }} ({{ ret.component.odo_remocao?.toLocaleString('pt-BR') ?? '—' }} km)
              <span v-if="ret.component.motivo_troca"> · {{ ret.component.motivo_troca }}</span>
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- ABA 3: PEÇAS (Bateria, Relação/Correia, Pastilhas) -->
    <section v-else-if="subTab === 'pecas'" class="space-y-3.5">
      <div class="grid grid-cols-3 gap-2">
        <button
          type="button"
          :disabled="!isOnline"
          class="min-h-11 px-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-45"
          @click="openCreateComponent('bateria')"
        >
          <Plus class="w-3.5 h-3.5" />
          Bateria
        </button>
        <button
          type="button"
          :disabled="!isOnline"
          class="min-h-11 px-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-45"
          @click="openCreateComponent('transmissao')"
        >
          <Plus class="w-3.5 h-3.5" />
          Relação
        </button>
        <button
          type="button"
          :disabled="!isOnline"
          class="min-h-11 px-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-45"
          @click="openCreateComponent('pastilha_freio')"
        >
          <Plus class="w-3.5 h-3.5" />
          Pastilha
        </button>
      </div>

      <!-- Leitura OCR de Bateria se disponível -->
      <div
        v-if="latestBatteryVolts !== null"
        class="rounded-2xl bg-slate-900 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs"
      >
        <span class="flex items-center gap-2 text-slate-300">
          <BatteryCharging class="w-4 h-4 text-emerald-400" />
          Última tensão lida no painel (OCR):
        </span>
        <strong
          class="tabular-nums font-extrabold"
          :class="latestBatteryVolts < 12.0 ? 'text-amber-300' : 'text-emerald-300'"
        >
          {{ latestBatteryVolts.toFixed(1).replace('.', ',') }}V
        </strong>
      </div>

      <div
        v-if="activeOtherParts.length === 0 && retiredOtherParts.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-1.5"
      >
        <Cog class="w-7 h-7 text-amber-400 mx-auto" />
        <p class="text-sm font-bold text-slate-100">Nenhum componente de desgaste cadastrado</p>
        <p class="text-xs text-slate-400">
          Controle Bateria (com garantia e leitura de volts), Kit Relação/Correia e Pastilhas de Freio para medir durabilidade real por marca.
        </p>
      </div>

      <ul v-if="activeOtherParts.length > 0" class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
        <li
          v-for="item in activeOtherParts"
          :key="item.component.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase"
                  :class="getStatusBadgeClass(item.status)"
                >
                  {{ item.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-bold text-cyan-300">
                  {{ getComponentTypeLabel(item.component.tipo_componente) }}
                  <template v-if="item.component.posicao !== 'unico'">
                    · {{ getComponentPositionLabel(item.component.posicao) }}
                  </template>
                </span>
                <span
                  v-if="item.emGarantia"
                  class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold"
                >
                  Garantia até {{ formatIsoDateBr(item.garantiaAteIso) }}
                </span>
              </div>
              <h3 class="text-sm font-extrabold text-slate-50">
                {{ item.component.marca }} {{ item.component.modelo || '' }}
              </h3>
              <p class="text-xs text-slate-300">{{ item.reason }}</p>
            </div>
          </div>

          <div v-if="item.percentualRestante !== null" class="space-y-1">
            <div class="flex justify-between text-[11px] tabular-nums text-slate-400">
              <span>Vida útil restante</span>
              <span class="font-bold text-slate-200">{{ item.percentualRestante }}%</span>
            </div>
            <div class="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="getBarColorClass(item.status)"
                :style="{ width: `${item.percentualRestante}%` }"
              />
            </div>
          </div>

          <p class="text-[11px] text-slate-400 tabular-nums">
            Instalado em {{ formatIsoDateBr(item.component.data_instalacao) }} ·
            {{ item.component.odo_instalacao.toLocaleString('pt-BR') }} km
            <span v-if="item.kmRodados !== null"> ({{ item.kmRodados.toLocaleString('pt-BR') }} km rodados)</span>
            <span v-if="item.component.especificacao"> · {{ item.component.especificacao }}</span>
          </p>

          <div class="flex items-center justify-between gap-2 pt-0.5">
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                @click="openEditComponent(item.component)"
              >
                <Pencil class="w-3.5 h-3.5" />
                Editar
              </button>
              <button
                type="button"
                class="min-h-9 px-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300"
                aria-label="Excluir componente"
                @click="handleDeleteComponent(item.component)"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-10 px-3 rounded-xl bg-amber-400/15 border border-amber-400/50 hover:bg-amber-400/25 text-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-45"
              @click="openReplaceComponent(item.component)"
            >
              <RefreshCw class="w-3.5 h-3.5" />
              Trocar peça
            </button>
          </div>
        </li>
      </ul>

      <div v-if="retiredOtherParts.length > 0" class="space-y-2 pt-1">
        <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
          Histórico de Durabilidade ({{ retiredOtherParts.length }})
        </h3>
        <div class="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
          <div
            v-for="ret in retiredOtherParts"
            :key="ret.component.id"
            class="rounded-2xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-1 tabular-nums"
          >
            <p class="text-sm font-bold text-slate-100">
              {{ getComponentTypeLabel(ret.component.tipo_componente) }} · {{ ret.component.marca }} {{ ret.component.modelo || '' }}
            </p>
            <p class="text-xs font-extrabold text-emerald-300">
              Durou {{ ret.stats.kmDuracao !== null ? `${ret.stats.kmDuracao.toLocaleString('pt-BR')} km` : '—' }}
              <span v-if="ret.stats.mesesDuracao !== null">
                · {{ String(ret.stats.mesesDuracao).replace('.', ',') }} meses
              </span>
              <span v-if="ret.stats.custoPorKm !== null" class="text-cyan-300">
                · R$ {{ ret.stats.custoPorKm.toFixed(3).replace('.', ',') }}/km
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- ABA 4: GARANTIA & PLANO GERAL (Regras + Edição) -->
    <section v-else-if="subTab === 'garantia'" class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="min-h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition"
          :class="
            showPlanRulesEditor
              ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
              : 'bg-slate-900 border-slate-700 text-slate-200'
          "
          @click="showPlanRulesEditor = !showPlanRulesEditor"
        >
          <Settings class="w-3.5 h-3.5" />
          {{ showPlanRulesEditor ? 'Voltar para Alertas' : 'Configurar Regras do Plano' }}
        </button>

        <button
          type="button"
          :disabled="!isOnline"
          class="min-h-10 px-3 rounded-xl bg-cyan-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1 disabled:opacity-45"
          @click="openNewPlan"
        >
          <Plus class="w-3.5 h-3.5" />
          Nova Regra
        </button>
      </div>

      <div
        v-if="plans.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-3"
      >
        <Wrench class="w-8 h-8 text-amber-400 mx-auto" />
        <p class="text-sm font-bold text-slate-100">Nenhum plano configurado para {{ vehicle.apelido }}</p>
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
      </div>

      <!-- Modo edição de regras -->
      <ul v-else-if="showPlanRulesEditor" class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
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
                @click="openEditPlan(plan)"
              >
                <Pencil class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="min-h-9 min-w-9 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 flex items-center justify-center"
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
                Excluir
              </button>
            </div>
          </div>
        </li>
      </ul>

      <!-- Alertas do plano (Garantia + Fluidos/Motor) -->
      <ul v-else class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
        <li
          v-for="item in evaluatedPlans"
          :key="item.plan.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase"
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
            <h3 class="text-sm font-extrabold text-slate-50">{{ item.plan.nome }}</h3>
            <p class="text-xs text-slate-300 leading-relaxed">{{ item.reason }}</p>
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
              <strong class="text-slate-100">{{ formatIsoDateBr(item.proximaDataIso) }}</strong>
              <span
                v-if="item.janelaDataMinIso && item.janelaDataMaxIso"
                class="block text-[10px] text-slate-400"
              >
                Margem: {{ formatIsoDateBr(item.janelaDataMinIso) }}–{{ formatIsoDateBr(item.janelaDataMaxIso) }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pt-0.5">
            <span class="text-[11px] text-slate-400 truncate tabular-nums">
              <template v-if="item.lastExecution">
                Último: {{ formatIsoDateBr(item.lastExecution.data_realizacao) }} ({{ item.lastExecution.odo_km.toLocaleString('pt-BR') }} km)
              </template>
              <template v-else>Nenhuma execução registrada</template>
            </span>

            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-10 px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/60 text-cyan-200 text-xs font-extrabold shrink-0 disabled:opacity-45"
              @click="openNewEntry(item)"
            >
              Registrar agora
            </button>
          </div>
        </li>
      </ul>
    </section>

    <!-- ABA 5: SEGURO, ASSISTÊNCIA 24H & DOCUMENTOS -->
    <section v-else-if="subTab === 'docs'" class="space-y-3">
      <button
        type="button"
        :disabled="!isOnline"
        class="w-full lg:w-auto min-h-12 px-4 lg:px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-45"
        @click="openCreateDoc"
      >
        <Plus class="w-4 h-4" />
        Adicionar Seguro / Documento
      </button>

      <div
        v-if="evaluatedDocs.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-1.5"
      >
        <ShieldCheck class="w-7 h-7 text-sky-400 mx-auto" />
        <p class="text-sm font-bold text-slate-100">Nenhum documento ou seguro salvo</p>
        <p class="text-xs text-slate-400">
          Salve sua apólice, telefone do guincho 24h (acessível offline na estrada!), IPVA, Licenciamento e vencimento da garantia.
        </p>
      </div>

      <ul v-else class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
        <li
          v-for="item in evaluatedDocs"
          :key="item.document.id"
          class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
          :class="getCardBorderClass(item.status)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase"
                  :class="getStatusBadgeClass(item.status)"
                >
                  {{ item.statusLabel }}
                </span>
                <span class="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-bold text-sky-300">
                  {{ getDocumentTypeLabel(item.document.tipo) }}
                </span>
              </div>
              <h3 class="text-sm font-extrabold text-slate-50">{{ item.document.titulo }}</h3>
              <p class="text-xs text-slate-300">{{ item.reason }}</p>
            </div>

            <span v-if="item.document.valor !== null" class="text-xs font-extrabold text-cyan-300 tabular-nums shrink-0">
              {{ currencyFormatter.format(Number(item.document.valor)) }}
            </span>
          </div>

          <div class="text-[11px] text-slate-400 space-y-0.5 tabular-nums">
            <p v-if="item.document.entidade || item.document.numero_documento">
              {{ item.document.entidade || '—' }}
              <span v-if="item.document.numero_documento"> · Nº {{ item.document.numero_documento }}</span>
            </p>
            <p v-if="item.document.data_vencimento">
              Vencimento: <strong class="text-slate-200">{{ formatIsoDateBr(item.document.data_vencimento) }}</strong>
            </p>
            <p v-if="item.document.observacoes" class="text-slate-300">{{ item.document.observacoes }}</p>
          </div>

          <div
            v-if="confirmDeleteDocId === item.document.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-2.5 flex items-center justify-between gap-2"
          >
            <span class="text-xs text-red-200 font-semibold">Excluir este documento?</span>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 rounded bg-slate-900 text-xs font-bold text-slate-200"
                @click="confirmDeleteDocId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingDocId === item.document.id"
                class="px-2.5 py-1 rounded bg-red-500 text-xs font-extrabold text-slate-950"
                @click="handleDeleteDoc(item.document)"
              >
                Confirmar
              </button>
            </div>
          </div>

          <div v-else class="flex items-center justify-between gap-2 pt-0.5">
            <a
              v-if="item.document.telefone_emergencia"
              :href="sanitizeTelHref(item.document.telefone_emergencia)"
              class="min-h-10 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Phone class="w-3.5 h-3.5" />
              Ligar 24h ({{ item.document.telefone_emergencia }})
            </a>
            <span v-else />

            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1"
                @click="openEditDoc(item.document)"
              >
                <Pencil class="w-3.5 h-3.5" />
                Editar
              </button>
              <button
                type="button"
                class="min-h-9 px-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300"
                aria-label="Excluir documento"
                @click="confirmDeleteDocId = item.document.id"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <!-- ABA 6: HISTÓRICO DE MANUTENÇÕES -->
    <section v-else class="space-y-2.5">
      <div
        v-if="maintenances.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
      >
        Nenhuma revisão ou manutenção registrada para {{ vehicle.apelido }} ainda.
      </div>

      <ul v-else class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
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
              <h3 class="text-sm font-extrabold text-slate-50">{{ entry.titulo }}</h3>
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
                Confirmar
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

    <RoutineModal
      v-model="showRoutineModal"
      :vehicle-id="vehicle.id"
      :editing-routine="editingRoutine"
      :is-online="isOnline"
      @saved="feedbackMsg = $event"
    />

    <VehicleComponentModal
      v-model="showComponentModal"
      :vehicle-id="vehicle.id"
      :vehicle-type="vehicle.tipo"
      :mode="componentModalMode"
      :target-component="targetComponent"
      :default-type="defaultComponentType"
      :current-odo-km="currentOdoKm"
      :is-online="isOnline"
      @saved="feedbackMsg = $event"
    />

    <VehicleDocumentModal
      v-model="showDocModal"
      :vehicle-id="vehicle.id"
      :editing-doc="editingDoc"
      :is-online="isOnline"
      @saved="feedbackMsg = $event"
    />
  </div>
</template>
