<script setup lang="ts">
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  Bike,
  Camera,
  Car,
  CheckCircle2,
  ChevronRight,
  Compass,
  Droplets,
  Fuel,
  Gauge,
  Heart,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Warehouse,
  Wrench,
  X,
} from 'lucide-vue-next'
import { getFuelTypeLabel, type FuelEntryRecord } from '~/utils/fuelCalculations'
import {
  formatAvgPainel,
  formatBatteryVoltage,
  formatTirePressure,
} from '~/utils/fuelTelemetry'
import {
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
} from '~/utils/maintenanceCalculations'
import {
  buildUnifiedGarageAlerts,
  evaluateVehicleComponent,
  evaluateVehicleDocument,
} from '~/utils/vehicleLifecycle'
import { getTripDateRangeSummary } from '~/utils/tripHelpers'

const { activeVehicle, initialized: vehiclesInitialized } = useActiveVehicle()
const { isAdmin, effectivePlan } = useUserProfile()
const { trips, activeTrip, fetchTrips } = useTrips()
const { plans: maintPlans, maintenances, fetchMaintenance } = useMaintenance()
const {
  components: vehicleComponents,
  documents: vehicleDocuments,
  fetchLifecycle,
} = useVehicleLifecycle()

function getTripTitleById(tripId: string | null | undefined): string | null {
  if (!tripId) {
    return null
  }
  return trips.value.find((t) => t.id === tripId)?.titulo ?? null
}
const { isOnline, pendingSyncCount } = useNetworkStatus()
const { syncing, lastSyncError, syncPendingEntries } = useFuelQueue()
const {
  combinedEntries,
  calculatedItems,
  historyDescending,
  summary,
  hasLoadedActiveVehicle,
  loading: loadingEntries,
  error: entriesError,
  hydrateEntriesFromCache,
  fetchEntries,
} = useFuelStats()

const unifiedCurrentOdoKm = computed(() => {
  const fuelOdos = combinedEntries.value.map((e) => e.odo_km)
  const maintOdos = maintenances.value.map((m) => m.odo_km)
  const compOdos = vehicleComponents.value.flatMap((c) => [c.odo_instalacao, c.odo_remocao])
  return computeCurrentVehicleOdometer(fuelOdos, [...maintOdos, ...compOdos]) ?? summary.value.ultimoOdoKm
})

const maintenanceAlertSummary = computed(() => {
  const vehicle = activeVehicle.value
  if (!vehicle) {
    return null
  }
  const evaluatedPlans = evaluateAllMaintenancePlans(
    maintPlans.value,
    vehicle,
    maintenances.value,
    unifiedCurrentOdoKm.value,
  )
  const evaluatedComps = vehicleComponents.value
    .filter((c) => c.status === 'ativo')
    .map((c) => evaluateVehicleComponent(c, vehicle, unifiedCurrentOdoKm.value))
  const evaluatedDocs = vehicleDocuments.value.map((d) => evaluateVehicleDocument(d))
  const unified = buildUnifiedGarageAlerts(evaluatedPlans, evaluatedComps, evaluatedDocs)
  const vencidos = unified.filter((a) => a.status === 'vencido').length
  const atencao = unified.filter((a) => a.status === 'atencao').length
  const proximoAlerta = unified.find((a) => a.status === 'vencido' || a.status === 'atencao') ?? null
  return {
    vencidos,
    atencao,
    totalAlertasAtivos: vencidos + atencao,
    proximoAlerta,
  }
})

const isInitialPageLoading = computed(() => {
  return (
    !vehiclesInitialized.value ||
    (Boolean(activeVehicle.value) && !hasLoadedActiveVehicle.value && !entriesError.value)
  )
})

const sparklinePath = computed(() => {
  const valid = calculatedItems.value
    .filter((item) => item.kmPorLitro !== null)
    .slice(-8)
    .map((item) => item.kmPorLitro as number)

  if (valid.length < 2) {
    return null
  }

  const min = Math.min(...valid)
  const max = Math.max(...valid)
  const span = max - min || 1
  const w = 88
  const h = 28
  const padY = 4

  return valid
    .map((val, idx) => {
      const x = (idx / (valid.length - 1)) * w
      const y = padY + (h - padY * 2) - ((val - min) / span) * (h - padY * 2)
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
})

const isFuelModalOpen = ref(false)
const editingEntry = ref<FuelEntryRecord | null>(null)
const editingOdoEntry = ref<FuelEntryRecord | null>(null)
const viewingPhotosEntry = ref<FuelEntryRecord | null>(null)
const feedbackBanner = ref<{ kind: 'success' | 'offline'; text: string } | null>(null)
const historySortOrder = ref<'desc' | 'asc'>('desc')

const SUPPORT_BANNER_DISMISS_KEY = 'meus_veiculos:support_banner_dismissed_at'
const SUPPORT_BANNER_COOLDOWN_MS = 30 * 86_400_000
const supportBannerDismissed = ref(false)

onMounted(() => {
  if (!import.meta.client) {
    return
  }
  try {
    const raw = localStorage.getItem(SUPPORT_BANNER_DISMISS_KEY)
    const dismissedAt = raw ? Number(raw) : 0
    if (Number.isFinite(dismissedAt) && Date.now() - dismissedAt < SUPPORT_BANNER_COOLDOWN_MS) {
      supportBannerDismissed.value = true
    }
  } catch {
    // Ignora erro de localStorage
  }
})

function dismissSupportBanner() {
  supportBannerDismissed.value = true
  if (import.meta.client) {
    try {
      localStorage.setItem(SUPPORT_BANNER_DISMISS_KEY, String(Date.now()))
    } catch {
      // Ignora erro de localStorage
    }
  }
}

const showSupportBanner = computed(
  () =>
    effectivePlan.value === 'free' &&
    !isAdmin.value &&
    combinedEntries.value.length >= 3 &&
    !supportBannerDismissed.value,
)

const displayedHistory = computed(() => {
  return historySortOrder.value === 'desc' ? historyDescending.value : calculatedItems.value
})

watch(
  () => activeVehicle.value?.id,
  (vehicleId) => {
    if (vehicleId) {
      hydrateEntriesFromCache(vehicleId)
    }
    void fetchEntries(vehicleId)
    void fetchTrips(vehicleId)
    void fetchMaintenance(vehicleId)
    void fetchLifecycle(vehicleId)
  },
  { immediate: true },
)

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return dateFormatter.format(date)
}

function formatDecimal(val: number | null, decimals: number): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return '—'
  }
  return val.toFixed(decimals).replace('.', ',')
}

function formatLiters(val: number | null): string {
  if (val === null || val === undefined) {
    return '—'
  }
  return `${formatDecimal(Number(val), 2)} L`
}

function formatPricePerLiter(val: number | null): string {
  if (val === null || val === undefined) {
    return '—'
  }
  return `R$ ${formatDecimal(Number(val), 3)}/L`
}

async function handleFuelSaved(result: {
  id: string
  status: 'synced' | 'pending'
  vehicleId: string
  isEdit: boolean
}) {
  editingEntry.value = null
  if (result.status === 'pending') {
    void fetchEntries(result.vehicleId)
  } else {
    await fetchEntries(result.vehicleId)
  }
  if (result.isEdit) {
    feedbackBanner.value =
      result.status === 'synced'
        ? { kind: 'success', text: 'Abastecimento atualizado e consumo recalculado.' }
        : { kind: 'offline', text: 'Alteração salva na fila offline.' }
    return
  }
  feedbackBanner.value =
    result.status === 'synced'
      ? { kind: 'success', text: 'Abastecimento salvo e métricas atualizadas.' }
      : { kind: 'offline', text: 'Salvo na fila offline — será enviado automaticamente ao reconectar.' }
}

function openNewFuelModal() {
  editingEntry.value = null
  isFuelModalOpen.value = true
}

function openEditFuelModal(entry: FuelEntryRecord) {
  editingEntry.value = entry
  isFuelModalOpen.value = true
}

function handleFuelDeleted() {
  editingEntry.value = null
  feedbackBanner.value = { kind: 'success', text: 'Abastecimento excluído e histórico recalculado.' }
}

async function handleSyncNow() {
  const result = await syncPendingEntries()
  if (activeVehicle.value) {
    await fetchEntries(activeVehicle.value.id)
  }
  if (result.synced > 0) {
    feedbackBanner.value = {
      kind: 'success',
      text: `${result.synced} lançamento${result.synced > 1 ? 's' : ''} sincronizado${result.synced > 1 ? 's' : ''} com sucesso.`,
    }
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Skeleton inicial unificado (evita mostrar KPIs zerados antes da lista carregar) -->
    <div v-if="isInitialPageLoading" class="space-y-3">
      <div class="h-36 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div class="h-22 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
        <div class="h-22 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
        <div class="h-22 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
        <div class="h-22 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      </div>
      <div class="h-14 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      <div class="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      <div class="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
    </div>

    <!-- Estado sem veículo -->
    <section
      v-else-if="!activeVehicle"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4 lg:max-w-xl lg:mx-auto"
    >
      <div class="flex items-start gap-3">
        <div class="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
          <Warehouse class="w-5 h-5 text-cyan-400" />
        </div>
        <div class="space-y-1">
          <h1 class="text-lg font-bold text-slate-50">
            Nenhum veículo na Garagem
          </h1>
          <p class="text-sm text-slate-300 leading-relaxed">
            Cadastre sua primeira moto ou carro para registrar abastecimentos com leitura rápida na bomba.
          </p>
        </div>
      </div>

      <div class="space-y-2.5">
        <NuxtLink
          v-if="isAdmin"
          to="/admin"
          class="w-full min-h-13 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2 transition"
        >
          <ShieldCheck class="w-5 h-5" />
          Abrir Painel Admin
        </NuxtLink>

        <NuxtLink
          to="/garagem"
          class="w-full min-h-13 px-4 rounded-xl font-extrabold text-base flex items-center justify-center gap-2 transition"
          :class="
            isAdmin
              ? 'bg-slate-950 border border-slate-700 hover:border-cyan-400 text-slate-200'
              : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
          "
        >
          <Plus class="w-5 h-5" />
          Cadastrar primeiro veículo
        </NuxtLink>
      </div>
    </section>

    <!-- Painel principal do veículo ativo -->
    <template v-else>
      <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-6">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <component
                :is="activeVehicle.tipo === 'carro' ? Car : Bike"
                class="w-6 h-6 text-cyan-400"
              />
            </div>
            <div class="min-w-0">
              <h1 class="text-lg font-extrabold text-slate-50 truncate">
                {{ activeVehicle.apelido }}
              </h1>
              <p class="text-xs text-slate-300 truncate">
                {{ activeVehicle.marca }} {{ activeVehicle.modelo }}
                <span v-if="activeVehicle.ano"> · {{ activeVehicle.ano }}</span>
                <span v-if="activeVehicle.placa"> · {{ activeVehicle.placa }}</span>
              </p>
            </div>
          </div>

          <span
            v-if="activeVehicle.modo_uso_severo"
            class="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold shrink-0"
          >
            Uso Severo
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2.5 pt-1 lg:pt-0 lg:min-w-80 lg:shrink-0">
          <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5">
            <div class="flex items-center gap-1.5 text-[11px] text-slate-400 font-semibold uppercase tracking-wide">
              <Droplets class="w-3.5 h-3.5 text-cyan-400" />
              Tanque
            </div>
            <p class="mt-0.5 text-sm font-bold text-slate-100 tabular-nums">
              {{ formatDecimal(Number(activeVehicle.capacidade_tanque_litros), 1) }} L
              <span v-if="activeVehicle.reserva_litros !== null" class="text-xs font-normal text-slate-400">
                (res. {{ formatDecimal(Number(activeVehicle.reserva_litros), 1) }} L)
              </span>
            </p>
          </div>

          <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5">
            <div class="flex items-center gap-1.5 text-[11px] text-slate-400 font-semibold uppercase tracking-wide">
              <Gauge class="w-3.5 h-3.5 text-amber-400" />
              Pressão a frio
            </div>
            <p class="mt-0.5 text-sm font-bold text-slate-100 tabular-nums">
              <template v-if="activeVehicle.pressao_dianteiro_psi !== null || activeVehicle.pressao_traseiro_psi !== null">
                {{ activeVehicle.pressao_dianteiro_psi !== null ? formatDecimal(Number(activeVehicle.pressao_dianteiro_psi), 1) : '—' }}
                /
                {{ activeVehicle.pressao_traseiro_psi !== null ? formatDecimal(Number(activeVehicle.pressao_traseiro_psi), 1) : '—' }}
                psi
              </template>
              <template v-else>
                Não informada
              </template>
            </p>
          </div>
        </div>
      </section>

      <!-- Banner de alerta de manutenção / garantia (Fase 3) -->
      <NuxtLink
        v-if="maintenanceAlertSummary && maintenanceAlertSummary.totalAlertasAtivos > 0"
        to="/garagem?tab=manutencao"
        class="rounded-2xl p-3.5 flex items-center justify-between gap-3 border transition"
        :class="
          maintenanceAlertSummary.vencidos > 0
            ? 'bg-red-500/15 border-red-500/50 hover:border-red-400'
            : 'bg-amber-500/15 border-amber-500/45 hover:border-amber-400'
        "
      >
        <div class="flex items-center gap-3 min-w-0">
          <div
            class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            :class="
              maintenanceAlertSummary.vencidos > 0
                ? 'bg-red-500/20 border-red-400/50'
                : 'bg-amber-500/20 border-amber-400/50'
            "
          >
            <Wrench
              class="w-5 h-5"
              :class="maintenanceAlertSummary.vencidos > 0 ? 'text-red-300' : 'text-amber-300'"
            />
          </div>
          <div class="min-w-0">
            <span
              class="block text-[10px] font-extrabold uppercase tracking-wider"
              :class="maintenanceAlertSummary.vencidos > 0 ? 'text-red-300' : 'text-amber-300'"
            >
              {{
                maintenanceAlertSummary.vencidos > 0
                  ? `${maintenanceAlertSummary.vencidos} manutenção(ões) vencida(s)`
                  : `${maintenanceAlertSummary.atencao} alerta(s) de manutenção`
              }}
            </span>
            <span class="block text-sm font-extrabold text-slate-50 truncate">
              {{ maintenanceAlertSummary.proximoAlerta?.title }}
            </span>
          </div>
        </div>
        <ChevronRight
          class="w-4 h-4 shrink-0"
          :class="maintenanceAlertSummary.vencidos > 0 ? 'text-red-300' : 'text-amber-300'"
        />
      </NuxtLink>
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3">
        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Último Odômetro
          </p>
          <p class="mt-1 text-lg font-extrabold text-slate-50 tabular-nums">
            {{ unifiedCurrentOdoKm !== null ? `${unifiedCurrentOdoKm.toLocaleString('pt-BR')} km` : '—' }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            Medido: {{ summary.distanciaTotalKm.toLocaleString('pt-BR') }} km
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Média Real
          </p>
          <p class="mt-1 text-lg font-extrabold text-cyan-300 tabular-nums">
            {{ summary.mediaGeralKmPorL !== null ? `${formatDecimal(summary.mediaGeralKmPorL, 2)} km/L` : '—' }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            Último trecho: {{ summary.ultimoConsumoKmPorL !== null ? `${formatDecimal(summary.ultimoConsumoKmPorL, 2)} km/L` : '—' }}
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Custo Médio / km
          </p>
          <p class="mt-1 text-lg font-extrabold text-amber-300 tabular-nums">
            {{ summary.custoMedioPorKm !== null ? `R$ ${formatDecimal(summary.custoMedioPorKm, 2)}/km` : '—' }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            {{ summary.pendentesFaltaPainel > 0 ? `${summary.pendentesFaltaPainel} sem painel` : 'Painéis em dia' }}
          </p>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
            Total Acumulado
          </p>
          <p class="mt-1 text-lg font-extrabold text-slate-50 tabular-nums">
            {{ currencyFormatter.format(summary.totalGasto) }}
          </p>
          <p class="text-[11px] text-slate-400 tabular-nums">
            {{ formatDecimal(summary.totalLitros, 2) }} L abastecidos
          </p>
        </div>
      </section>

      <!-- Área operacional (esquerda no desktop) + Histórico (direita no desktop) -->
      <div class="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <div class="space-y-4 lg:col-span-5 lg:sticky lg:top-20">
          <!-- Banner de viagem ativa (Fase 2) -->
          <NuxtLink
            v-if="activeTrip"
            :to="`/viagem?id=${activeTrip.id}`"
            class="rounded-2xl bg-cyan-500/10 border border-cyan-400/50 hover:border-cyan-300 p-3.5 flex items-center justify-between gap-3 transition"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                <Compass class="w-5 h-5 text-cyan-300" />
              </div>
              <div class="min-w-0">
                <span class="block text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                  Viagem em andamento · vínculo automático ativo
                </span>
                <span class="block text-sm font-extrabold text-slate-50 truncate">
                  {{ activeTrip.titulo }}
                </span>
                <span
                  v-if="getTripDateRangeSummary(activeTrip).rangeLabel"
                  class="block text-[11px] text-cyan-200/90 tabular-nums"
                >
                  {{ getTripDateRangeSummary(activeTrip).rangeLabel }}
                </span>
              </div>
            </div>
            <ChevronRight class="w-4 h-4 text-cyan-300 shrink-0" />
          </NuxtLink>

          <!-- Card-atalho para Gráficos & Relatórios completos -->
          <NuxtLink
            to="/relatorios"
            class="min-h-14 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/60 active:scale-[0.99] px-4 py-3 flex items-center justify-between gap-3 transition"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
                <BarChart3 class="w-5 h-5 text-cyan-400" />
              </div>
              <div class="min-w-0">
                <p class="text-sm font-bold text-slate-100 truncate">
                  Gráficos &amp; Relatórios
                </p>
                <p class="text-[11px] text-slate-400 truncate">
                  Consumo, autonomia, recordes e ranking de postos
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <svg
                v-if="sparklinePath"
                viewBox="0 0 88 28"
                class="w-20 h-7 overflow-visible"
                aria-hidden="true"
              >
                <path
                  :d="sparklinePath"
                  fill="none"
                  stroke="#22d3ee"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <ChevronRight class="w-4 h-4 text-slate-400" />
            </div>
          </NuxtLink>

          <!-- Banner discreto e fechável de incentivo ao projeto (após 3+ registros no plano free) -->
          <section
            v-if="showSupportBanner"
            class="rounded-2xl bg-slate-900 border border-amber-500/35 p-3.5 flex items-start justify-between gap-2.5"
          >
            <NuxtLink to="/apoiar" class="flex items-start gap-2.5 min-w-0 flex-1 group">
              <div class="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0 mt-0.5">
                <Heart class="w-4 h-4 text-amber-300" />
              </div>
              <div class="min-w-0 space-y-0.5">
                <p class="text-xs font-extrabold text-amber-200 group-hover:text-amber-100">
                  O Meus Veículos está te ajudando na estrada?
                </p>
                <p class="text-[11px] text-slate-300 leading-snug">
                  Projeto independente sem anúncios. Veja como apoiar os custos de IA e ganhar Plano Pro →
                </p>
              </div>
            </NuxtLink>
            <button
              type="button"
              class="p-1.5 text-slate-400 hover:text-slate-100 shrink-0"
              aria-label="Dispensar aviso de apoio por 30 dias"
              @click="dismissSupportBanner"
            >
              <X class="w-4 h-4" />
            </button>
          </section>

          <!-- Banner de fila offline -->
          <section
            v-if="pendingSyncCount > 0"
            class="rounded-2xl bg-amber-500/15 border border-amber-500/50 p-3.5 flex items-center justify-between gap-3"
          >
            <div class="space-y-0.5 min-w-0">
              <p class="text-xs font-extrabold text-amber-200">
                {{ pendingSyncCount }} abastecimento{{ pendingSyncCount > 1 ? 's' : '' }} na fila offline
              </p>
              <p v-if="lastSyncError" class="text-[11px] text-amber-300 truncate">
                {{ lastSyncError }}
              </p>
              <p v-else class="text-[11px] text-amber-100">
                {{ isOnline ? 'Pronto para enviar ao Supabase.' : 'Será enviado automaticamente ao reconectar.' }}
              </p>
            </div>

            <button
              v-if="isOnline"
              type="button"
              :disabled="syncing"
              class="min-h-12 px-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              @click="handleSyncNow"
            >
              <RefreshCw class="w-4 h-4" :class="syncing ? 'animate-spin' : ''" />
              {{ syncing ? 'Enviando...' : 'Sincronizar' }}
            </button>
          </section>

          <!-- Feedback pós-salvamento -->
          <div
            v-if="feedbackBanner"
            class="rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border"
            :class="
              feedbackBanner.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
            "
          >
            <span class="flex items-center gap-2">
              <CheckCircle2 class="w-4 h-4 shrink-0" />
              {{ feedbackBanner.text }}
            </span>
            <button type="button" class="underline text-[11px]" @click="feedbackBanner = null">
              Fechar
            </button>
          </div>

          <!-- Botão primário na estrada -->
          <button
            type="button"
            class="w-full min-h-14 px-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base shadow-lg shadow-cyan-950/50 flex items-center justify-center gap-2.5 transition"
            @click="openNewFuelModal"
          >
            <Camera class="w-5 h-5" />
            Novo Abastecimento
          </button>
        </div>

        <!-- Histórico completo desde 0 km -->
        <section class="space-y-2.5 lg:col-span-7">
        <div class="flex items-center justify-between gap-2 px-1">
          <h2 class="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2 min-w-0">
            <Fuel class="w-4 h-4 text-cyan-400 shrink-0" />
            <span class="truncate">Histórico ({{ activeVehicle.apelido }})</span>
          </h2>
          <div class="flex items-center gap-2 shrink-0">
            <button
              v-if="displayedHistory.length > 1"
              type="button"
              class="min-h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-400/60 text-[11px] font-bold text-slate-200 flex items-center gap-1.5 transition"
              @click="historySortOrder = historySortOrder === 'desc' ? 'asc' : 'desc'"
            >
              <ArrowUpDown class="w-3.5 h-3.5 text-cyan-400" />
              {{ historySortOrder === 'desc' ? 'Mais recentes' : 'Mais antigos' }}
            </button>
            <span class="text-xs text-slate-400 tabular-nums">
              {{ displayedHistory.length }} registro{{ displayedHistory.length === 1 ? '' : 's' }}
            </span>
          </div>
        </div>

        <div v-if="loadingEntries && !hasLoadedActiveVehicle" class="space-y-2">
          <div class="h-20 rounded-xl bg-slate-900 border border-slate-800 animate-pulse" />
          <div class="h-20 rounded-xl bg-slate-900 border border-slate-800 animate-pulse" />
        </div>

        <div
          v-else-if="entriesError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm text-red-200"
        >
          {{ entriesError }}
        </div>

        <div
          v-else-if="displayedHistory.length === 0"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-1"
        >
          <p class="text-sm font-semibold text-slate-200">
            Nenhum abastecimento registrado para {{ activeVehicle.apelido }}.
          </p>
          <p class="text-xs text-slate-400">
            Use o botão acima quando parar no posto para iniciar o histórico.
          </p>
        </div>

        <ul v-else class="space-y-2.5">
          <li
            v-for="item in displayedHistory"
            :key="item.entry.id"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5"
          >
            <!-- Linha 1: Cabeçalho padrão -->
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="text-xs text-slate-400 tabular-nums">
                  {{ formatDate(item.entry.data_hora) }}
                </p>
                <p class="text-sm font-bold text-slate-100 truncate">
                  {{ item.entry.posto_nome || (item.isMarcoInicial ? 'Marco Inicial (0 km)' : 'Posto não informado') }}
                </p>
              </div>
              <div class="text-right shrink-0">
                <span class="block text-base font-extrabold text-cyan-300 tabular-nums">
                  {{ currencyFormatter.format(Number(item.entry.valor_pago)) }}
                </span>
                <span
                  v-if="!item.isMarcoInicial"
                  class="block text-xs font-extrabold tabular-nums"
                  :class="item.kmPorLitro !== null ? 'text-emerald-300' : 'text-slate-500'"
                >
                  {{ item.kmPorLitro !== null ? `${formatDecimal(item.kmPorLitro, 2)} km/L` : '—' }}
                </span>
              </div>
            </div>

            <!-- Marco Inicial (0 km): layout próprio enxuto -->
            <template v-if="item.isMarcoInicial">
              <div class="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 text-xs tabular-nums">
                <div>
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Odômetro</span>
                  <strong class="text-slate-100">
                    {{ item.entry.odo_km !== null ? `${item.entry.odo_km.toLocaleString('pt-BR')} km` : '0 km' }}
                  </strong>
                </div>
                <div>
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Registro</span>
                  <strong class="text-cyan-300">Entrega / 0 km</strong>
                </div>
              </div>
            </template>

            <!-- Abastecimentos: Grade fixa 2x2 + Faixa fixa de Painel (sempre na mesma ordem) -->
            <template v-else>
              <!-- Linha 2: Grade fixa 2x2 (4 colunas no desktop) -->
              <div class="grid grid-cols-2 lg:grid-cols-4 gap-x-3 gap-y-2 rounded-xl bg-slate-950/60 border border-slate-800/80 px-3 py-2 text-xs tabular-nums">
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Odômetro</span>
                  <span class="font-bold text-slate-100">
                    {{ item.entry.odo_km !== null ? `${item.entry.odo_km.toLocaleString('pt-BR')} km` : '—' }}
                  </span>
                  <span v-if="item.distanciaKm !== null" class="text-[11px] text-slate-400">
                    (+{{ item.distanciaKm.toLocaleString('pt-BR') }} km)
                  </span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Volume</span>
                  <strong class="text-slate-100">{{ formatLiters(item.entry.litros) }}</strong>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Preço/L</span>
                  <strong class="text-slate-100">{{ formatPricePerLiter(item.entry.preco_litro) }}</strong>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Custo/km</span>
                  <strong :class="item.custoPorKm !== null ? 'text-amber-300' : 'text-slate-500'">
                    {{ item.custoPorKm !== null ? `R$ ${formatDecimal(item.custoPorKm, 2)}/km` : '—' }}
                  </strong>
                </div>
              </div>

              <!-- Linha 3: Faixa fixa de Telemetria do Painel (sempre exibida com — quando vazio) -->
              <div class="grid grid-cols-3 gap-2 rounded-xl bg-slate-950/40 border border-slate-800/70 px-3 py-1.5 text-xs tabular-nums">
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Pneus</span>
                  <span
                    class="block truncate font-semibold"
                    :class="
                      item.entry.pressao_dianteiro_psi || item.entry.pressao_traseiro_psi
                        ? 'text-slate-200'
                        : 'text-slate-500'
                    "
                  >
                    {{ formatTirePressure(item.entry.pressao_dianteiro_psi, item.entry.pressao_traseiro_psi) }}
                  </span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">Bateria</span>
                  <span
                    class="block truncate font-semibold"
                    :class="item.entry.bateria_volts ? 'text-slate-200' : 'text-slate-500'"
                  >
                    {{ formatBatteryVoltage(item.entry.bateria_volts) }}
                  </span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">AVG Painel</span>
                  <span
                    class="block truncate font-semibold"
                    :class="item.entry.avg_painel ? 'text-slate-200' : 'text-slate-500'"
                  >
                    {{ formatAvgPainel(item.entry.avg_painel) }}
                  </span>
                </div>
              </div>
            </template>

            <!-- Linha 4: Observação livre (apenas quando houver nota) -->
            <p v-if="item.entry.observacoes" class="text-xs text-slate-400 leading-relaxed">
              {{ item.entry.observacoes }}
            </p>

            <!-- Linha 5: Rodapé padronizado -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <span
                  v-if="!item.isMarcoInicial"
                  class="inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold"
                  :class="
                    getFuelTypeLabel(item.entry.tipo_combustivel)
                      ? 'bg-slate-800 border-slate-700 text-cyan-200'
                      : 'bg-slate-950 border-slate-800 text-slate-500'
                  "
                >
                  {{ getFuelTypeLabel(item.entry.tipo_combustivel) || 'Combustível: —' }}
                </span>
                <span
                  v-if="!item.isMarcoInicial && item.entry.tanque_cheio"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700 text-slate-300 text-[11px] font-medium"
                >
                  Tanque Cheio
                </span>
                <span
                  v-if="item.entry.falta_painel || item.entry.odo_km === null"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-bold"
                >
                  <AlertTriangle class="w-3 h-3" />
                  Falta Painel
                </span>
                <span
                  v-if="!item.isMarcoInicial && !item.entry.tanque_cheio"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-semibold"
                >
                  Parcial
                </span>
                <span
                  v-if="item.consolidouRegistros"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold"
                >
                  Média consolidada
                </span>
                <span
                  v-if="item.isMarcoInicial"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[11px] font-semibold"
                >
                  Marco Inicial
                </span>
                <span
                  v-if="item.odoInconsistente"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/20 border border-red-500/50 text-red-200 text-[11px] font-bold"
                >
                  <AlertTriangle class="w-3 h-3" />
                  Ordem/Odo inconsistente
                </span>
                <span
                  v-if="item.isMisturaCombustivel"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-amber-200 text-[11px] font-semibold"
                >
                  Mistura
                </span>
                <span
                  v-else-if="item.trocaCombustivel"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-cyan-300 text-[11px] font-semibold"
                >
                  Troca de combustível
                </span>
                <span
                  v-if="getTripTitleById(item.entry.viagem_id)"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold"
                >
                  <Compass class="w-3 h-3" />
                  {{ getTripTitleById(item.entry.viagem_id) }}
                </span>
                <span
                  v-if="item.entry.sync_status === 'pending'"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[11px] font-extrabold"
                >
                  Offline
                </span>
              </div>

              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  v-if="!item.isMarcoInicial && (item.entry.falta_painel || item.entry.odo_km === null)"
                  type="button"
                  class="min-h-11 px-3 rounded-xl bg-slate-950 border border-amber-500/50 text-amber-300 text-xs font-bold hover:bg-slate-800"
                  @click="editingOdoEntry = item.entry"
                >
                  Informar odômetro
                </button>
                <button
                  v-if="item.entry.foto_bomba_url || item.entry.foto_painel_url || item.entry.sync_status === 'pending'"
                  type="button"
                  class="min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 text-xs font-semibold inline-flex items-center gap-1"
                  aria-label="Ver fotos do abastecimento"
                  @click="viewingPhotosEntry = item.entry"
                >
                  <ImageIcon class="w-3.5 h-3.5" />
                  Fotos
                </button>
                <button
                  type="button"
                  class="min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 text-xs font-semibold inline-flex items-center gap-1"
                  aria-label="Editar abastecimento"
                  @click="openEditFuelModal(item.entry)"
                >
                  <Pencil class="w-3.5 h-3.5" />
                  Editar
                </button>
              </div>
            </div>
          </li>
        </ul>
        </section>
      </div>
    </template>

    <FuelEntryModal
      v-model="isFuelModalOpen"
      :editing-entry="editingEntry"
      @saved="handleFuelSaved"
      @deleted="handleFuelDeleted"
    />
    <EditOdoModal v-model:entry="editingOdoEntry" />
    <FuelPhotosModal v-model:entry="viewingPhotosEntry" />
  </div>
</template>
