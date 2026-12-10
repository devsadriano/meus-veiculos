<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Compass,
  Flag,
  Fuel,
  ListChecks,
  LoaderCircle,
  MapPin,
  Navigation,
  Play,
  Plus,
  Route as RouteIcon,
  Trash2,
  Warehouse,
  X,
} from 'lucide-vue-next'
import { getFuelTypeLabel, parsePtBrNumber, type FuelEntryRecord } from '~/utils/fuelCalculations'
import {
  TRIP_CHECKLIST_CATEGORY_OPTIONS,
  TRIP_STOP_TYPE_OPTIONS,
  calculateTripMetrics,
  getChecklistCategoryLabel,
  getStopTypeLabel,
  getTripStatusLabel,
  type TripChecklistCategory,
  type TripRecord,
  type TripStopType,
} from '~/utils/tripHelpers'

const route = useRoute()
const router = useRouter()
const { activeVehicle } = useActiveVehicle()
const { isOnline } = useNetworkStatus()
const { combinedEntries, summary, fetchEntries } = useFuelStats()
const {
  trips,
  activeTrip,
  stopsByTrip,
  checklistsByTrip,
  loading,
  loadingDetails,
  error,
  fetchTrips,
  fetchTripDetails,
  createTrip,
  startTrip,
  finishTrip,
  deleteTrip,
  addStop,
  toggleStopCheckin,
  deleteStop,
  addChecklistItem,
  applyDefaultChecklistPreset,
  toggleChecklistItem,
  deleteChecklistItem,
} = useTrips()

const selectedTripId = ref<string | null>(
  typeof route.query.id === 'string' && route.query.id.trim() ? route.query.id.trim() : null,
)
const activeTab = ref<'roadbook' | 'checklist' | 'abastecimentos'>('roadbook')

// Modal Nova Viagem
const showNewTripModal = ref(false)
const newTitulo = ref('')
const newOrigem = ref('')
const newDestino = ref('')
const newKmEstimadoStr = ref('')
const newObs = ref('')
const newIncludePreset = ref(true)
const creatingTrip = ref(false)

// Ações de ciclo de vida da viagem
const showOdoPrompt = ref<'start' | 'finish' | null>(null)
const lifecycleOdoStr = ref('')
const changingStatus = ref(false)
const confirmDeleteTrip = ref(false)
const deletingTrip = ref(false)

// Formulário de parada
const showAddStop = ref(false)
const stopTitulo = ref('')
const stopTipo = ref<TripStopType>('parada')
const stopKmStr = ref('')
const stopObs = ref('')
const savingStop = ref(false)

// Check-in de parada
const checkinModalStopId = ref<string | null>(null)
const checkinOdoStr = ref('')
const checkingInId = ref<string | null>(null)

// Formulário de checklist
const newCheckTitulo = ref('')
const newCheckCategoria = ref<TripChecklistCategory>('moto_veiculo')
const savingChecklist = ref(false)

// Modal de abastecimento vinculado à viagem
const isFuelModalOpen = ref(false)
const editingEntry = ref<FuelEntryRecord | null>(null)

const feedbackMsg = ref<string | null>(null)
const actionError = ref<string | null>(null)

watch(
  () => route.query.id,
  (qid) => {
    const val = typeof qid === 'string' && qid.trim() ? qid.trim() : null
    if (val !== selectedTripId.value) {
      selectedTripId.value = val
    }
  },
)

watch(
  () => activeVehicle.value?.id,
  async (vid) => {
    selectedTripId.value =
      typeof route.query.id === 'string' && route.query.id.trim() ? route.query.id.trim() : null
    if (vid) {
      await Promise.all([fetchTrips(vid, true), fetchEntries(vid)])
    }
  },
  { immediate: true },
)

const selectedTrip = computed<TripRecord | null>(() => {
  if (!selectedTripId.value) {
    return null
  }
  return trips.value.find((t) => t.id === selectedTripId.value) ?? null
})

watch(
  selectedTrip,
  (trip) => {
    showOdoPrompt.value = null
    confirmDeleteTrip.value = false
    actionError.value = null
    if (trip) {
      void fetchTripDetails(trip.id)
    }
  },
  { immediate: true },
)

function openTripDetail(tripId: string) {
  selectedTripId.value = tripId
  activeTab.value = 'roadbook'
  void router.replace({ query: { ...route.query, id: tripId } })
}

function closeTripDetail() {
  selectedTripId.value = null
  const nextQuery = { ...route.query }
  delete nextQuery.id
  void router.replace({ query: nextQuery })
}

const plannedTrips = computed(() => trips.value.filter((t) => t.status === 'planejada'))
const completedTrips = computed(() => trips.value.filter((t) => t.status === 'concluida'))

function entriesForTrip(tripId: string): FuelEntryRecord[] {
  return combinedEntries.value.filter((entry) => entry.viagem_id === tripId)
}

const selectedTripStops = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return stopsByTrip.value[selectedTrip.value.id] ?? []
})

const selectedTripChecklist = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return checklistsByTrip.value[selectedTrip.value.id] ?? []
})

const selectedTripEntries = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return entriesForTrip(selectedTrip.value.id).slice().reverse()
})

const selectedTripMetrics = computed(() => {
  if (!selectedTrip.value) {
    return null
  }
  return calculateTripMetrics(
    selectedTrip.value,
    entriesForTrip(selectedTrip.value.id),
    selectedTripStops.value,
    selectedTripChecklist.value,
  )
})

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return '—'
  }
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : dateFormatter.format(d)
}

function formatDecimal(val: number | null, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return '—'
  }
  return val.toFixed(decimals).replace('.', ',')
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'em_andamento':
      return 'bg-cyan-500/15 border-cyan-400/60 text-cyan-300'
    case 'concluida':
      return 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
    default:
      return 'bg-amber-500/15 border-amber-400/40 text-amber-300'
  }
}

function openNewTripForm() {
  newTitulo.value = ''
  newOrigem.value = ''
  newDestino.value = ''
  newKmEstimadoStr.value = ''
  newObs.value = ''
  newIncludePreset.value = true
  actionError.value = null
  showNewTripModal.value = true
}

async function handleCreateTrip() {
  if (!activeVehicle.value || !newTitulo.value.trim()) {
    return
  }
  actionError.value = null
  creatingTrip.value = true
  try {
    const kmParsed = parsePtBrNumber(newKmEstimadoStr.value)
    const created = await createTrip({
      veiculoId: activeVehicle.value.id,
      vehicleType: activeVehicle.value.tipo,
      titulo: newTitulo.value,
      origem: newOrigem.value,
      destino: newDestino.value,
      kmEstimado: kmParsed !== null && kmParsed >= 0 ? Math.round(kmParsed) : null,
      observacoes: newObs.value,
      includeDefaultChecklist: newIncludePreset.value,
    })
    showNewTripModal.value = false
    feedbackMsg.value = `Viagem "${created.titulo}" criada.`
    openTripDetail(created.id)
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao criar viagem.'
  } finally {
    creatingTrip.value = false
  }
}

function openLifecyclePrompt(mode: 'start' | 'finish') {
  showOdoPrompt.value = mode
  const lastOdo = summary.value.ultimoOdoKm
  lifecycleOdoStr.value = lastOdo !== null ? String(lastOdo) : ''
  actionError.value = null
}

async function handleConfirmLifecycle() {
  if (!selectedTrip.value || !showOdoPrompt.value) {
    return
  }
  actionError.value = null
  changingStatus.value = true
  const parsedOdo = parsePtBrNumber(lifecycleOdoStr.value)
  const odoVal = parsedOdo !== null && parsedOdo >= 0 ? Math.round(parsedOdo) : null

  try {
    if (showOdoPrompt.value === 'start') {
      await startTrip(selectedTrip.value, odoVal)
      feedbackMsg.value = 'Viagem iniciada! Novos abastecimentos serão vinculados automaticamente.'
    } else {
      await finishTrip(selectedTrip.value, odoVal)
      feedbackMsg.value = 'Viagem concluída e registrada no histórico.'
    }
    showOdoPrompt.value = null
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar status da viagem.'
  } finally {
    changingStatus.value = false
  }
}

async function handleDeleteTrip() {
  if (!selectedTrip.value || deletingTrip.value) {
    return
  }
  deletingTrip.value = true
  actionError.value = null
  try {
    const title = selectedTrip.value.titulo
    await deleteTrip(selectedTrip.value)
    closeTripDetail()
    feedbackMsg.value = `Viagem "${title}" excluída.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao excluir viagem.'
  } finally {
    deletingTrip.value = false
  }
}

async function handleAddStop() {
  if (!selectedTrip.value || !stopTitulo.value.trim()) {
    return
  }
  savingStop.value = true
  actionError.value = null
  try {
    const kmParsed = parsePtBrNumber(stopKmStr.value)
    await addStop({
      trip: selectedTrip.value,
      titulo: stopTitulo.value,
      tipo: stopTipo.value,
      kmPrevisto: kmParsed !== null && kmParsed >= 0 ? Math.round(kmParsed) : null,
      observacoes: stopObs.value,
    })
    stopTitulo.value = ''
    stopTipo.value = 'parada'
    stopKmStr.value = ''
    stopObs.value = ''
    showAddStop.value = false
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao adicionar parada.'
  } finally {
    savingStop.value = false
  }
}

async function handleToggleCheckin(stopId: string, withOdoPrompt = false) {
  const stop = selectedTripStops.value.find((s) => s.id === stopId)
  if (!stop) {
    return
  }
  if (!stop.checkin_em && !withOdoPrompt) {
    checkinModalStopId.value = stop.id
    const lastOdo = summary.value.ultimoOdoKm
    checkinOdoStr.value = lastOdo !== null ? String(lastOdo) : ''
    return
  }

  checkingInId.value = stop.id
  actionError.value = null
  try {
    const parsedOdo = withOdoPrompt ? parsePtBrNumber(checkinOdoStr.value) : null
    const odoVal = parsedOdo !== null && parsedOdo >= 0 ? Math.round(parsedOdo) : null
    await toggleStopCheckin(stop, odoVal)
    checkinModalStopId.value = null
    checkinOdoStr.value = ''
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao registrar check-in.'
  } finally {
    checkingInId.value = null
  }
}

async function handleAddChecklist() {
  if (!selectedTrip.value || !newCheckTitulo.value.trim()) {
    return
  }
  savingChecklist.value = true
  actionError.value = null
  try {
    await addChecklistItem({
      trip: selectedTrip.value,
      titulo: newCheckTitulo.value,
      categoria: newCheckCategoria.value,
    })
    newCheckTitulo.value = ''
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao adicionar item.'
  } finally {
    savingChecklist.value = false
  }
}

async function handleLoadPresetChecklist() {
  if (!selectedTrip.value || !activeVehicle.value) {
    return
  }
  savingChecklist.value = true
  actionError.value = null
  try {
    await applyDefaultChecklistPreset(selectedTrip.value, activeVehicle.value.tipo)
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao carregar checklist sugerido.'
  } finally {
    savingChecklist.value = false
  }
}

function openFuelForTrip() {
  editingEntry.value = null
  isFuelModalOpen.value = true
}

function openEditFuelFromTrip(entry: FuelEntryRecord) {
  editingEntry.value = entry
  isFuelModalOpen.value = true
}

async function handleFuelSavedFromTrip() {
  editingEntry.value = null
  if (activeVehicle.value) {
    await fetchEntries(activeVehicle.value.id)
  }
  feedbackMsg.value = 'Abastecimento salvo e vinculado à viagem.'
}

useHead({
  title: 'Diário de Viagem | Meus Veículos',
})
</script>

<template>
  <div class="space-y-4">
    <!-- Sem veículo ativo -->
    <section
      v-if="!activeVehicle"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
    >
      <div class="flex items-start gap-3">
        <div class="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
          <Warehouse class="w-5 h-5 text-cyan-400" />
        </div>
        <div class="space-y-1">
          <h1 class="text-lg font-extrabold text-slate-50">
            Cadastre um veículo primeiro
          </h1>
          <p class="text-sm text-slate-300 leading-relaxed">
            Para planejar roteiros, checklists e vincular abastecimentos de viagem, adicione sua moto ou carro na Garagem.
          </p>
        </div>
      </div>
      <NuxtLink
        to="/garagem"
        class="w-full min-h-13 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
      >
        Ir para a Garagem
      </NuxtLink>
    </section>

    <template v-else>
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

      <!-- MODO DETALHE DA VIAGEM -->
      <template v-if="selectedTrip && selectedTripMetrics">
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5"
            @click="closeTripDetail"
          >
            <ArrowLeft class="w-4 h-4" />
            Todas as viagens
          </button>

          <span
            class="px-2.5 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider"
            :class="getStatusBadgeClass(selectedTrip.status)"
          >
            {{ getTripStatusLabel(selectedTrip.status) }}
          </span>
        </div>

        <!-- Cartão de Cabeçalho da Viagem -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div class="space-y-1">
            <h1 class="text-xl font-extrabold text-slate-50">
              {{ selectedTrip.titulo }}
            </h1>
            <p
              v-if="selectedTrip.origem || selectedTrip.destino"
              class="text-xs text-slate-300 flex items-center gap-1.5"
            >
              <RouteIcon class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>{{ selectedTrip.origem || 'Origem' }} → {{ selectedTrip.destino || 'Destino' }}</span>
            </p>
            <p v-if="selectedTrip.observacoes" class="text-xs text-slate-400 leading-relaxed">
              {{ selectedTrip.observacoes }}
            </p>
          </div>

          <!-- Ações de ciclo de vida -->
          <div
            v-if="showOdoPrompt"
            class="rounded-xl bg-slate-950 border border-cyan-500/40 p-3 space-y-2.5"
          >
            <label for="trip-lifecycle-odo" class="block text-xs font-bold text-cyan-300">
              {{ showOdoPrompt === 'start' ? 'Odômetro inicial (km, opcional)' : 'Odômetro final (km, opcional)' }}
            </label>
            <input
              id="trip-lifecycle-odo"
              v-model="lifecycleOdoStr"
              type="text"
              inputmode="numeric"
              placeholder="Ex.: 1901"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-50 tabular-nums focus:outline-none focus:border-cyan-400"
            />
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="min-h-11 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                @click="showOdoPrompt = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="changingStatus"
                class="min-h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                @click="handleConfirmLifecycle"
              >
                <LoaderCircle v-if="changingStatus" class="w-4 h-4 animate-spin" />
                {{ showOdoPrompt === 'start' ? 'Confirmar início' : 'Concluir viagem' }}
              </button>
            </div>
          </div>

          <div v-else class="flex flex-wrap gap-2">
            <button
              v-if="selectedTrip.status === 'planejada'"
              type="button"
              :disabled="!isOnline || Boolean(activeTrip && activeTrip.id !== selectedTrip.id)"
              class="flex-1 min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
              @click="openLifecyclePrompt('start')"
            >
              <Play class="w-4 h-4" />
              Iniciar Viagem
            </button>

            <template v-else-if="selectedTrip.status === 'em_andamento'">
              <button
                type="button"
                class="flex-1 min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
                @click="openFuelForTrip"
              >
                <Fuel class="w-4 h-4" />
                Abastecer
              </button>
              <button
                type="button"
                :disabled="!isOnline"
                class="min-h-12 px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/50 hover:bg-emerald-500/25 text-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-45"
                @click="openLifecyclePrompt('finish')"
              >
                <Flag class="w-4 h-4" />
                Concluir
              </button>
            </template>

            <button
              v-if="!confirmDeleteTrip"
              type="button"
              class="min-h-12 min-w-12 px-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-red-500/50 text-slate-400 hover:text-red-300 flex items-center justify-center transition"
              aria-label="Excluir viagem"
              @click="confirmDeleteTrip = true"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>

          <p
            v-if="selectedTrip.status === 'planejada' && activeTrip && activeTrip.id !== selectedTrip.id"
            class="text-[11px] text-amber-300"
          >
            Conclua a viagem "{{ activeTrip.titulo }}" antes de iniciar outra neste veículo.
          </p>

          <div
            v-if="confirmDeleteTrip"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2"
          >
            <p class="text-xs text-red-200 font-semibold">
              Excluir viagem, paradas e checklist? Os abastecimentos vinculados continuam salvos no histórico.
            </p>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                @click="confirmDeleteTrip = false"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingTrip"
                class="min-h-10 rounded-lg bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold"
                @click="handleDeleteTrip"
              >
                {{ deletingTrip ? 'Excluindo...' : 'Confirmar exclusão' }}
              </button>
            </div>
          </div>
        </section>

        <!-- Grid de 4 KPIs da Viagem -->
        <section class="grid grid-cols-2 gap-2.5 tabular-nums">
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Distância</span>
            <p class="mt-0.5 text-lg font-extrabold text-slate-50">
              {{
                selectedTripMetrics.distanciaKm !== null
                  ? `${selectedTripMetrics.distanciaKm.toLocaleString('pt-BR')} km`
                  : selectedTrip.km_estimado
                    ? `~${selectedTrip.km_estimado.toLocaleString('pt-BR')} km`
                    : '—'
              }}
            </p>
            <span class="text-[11px] text-slate-500">
              {{ selectedTrip.odo_inicio !== null ? `Início ${selectedTrip.odo_inicio.toLocaleString('pt-BR')} km` : 'Sem odo inicial' }}
            </span>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Gasto viagem</span>
            <p class="mt-0.5 text-lg font-extrabold text-cyan-300">
              {{ currencyFormatter.format(selectedTripMetrics.totalGasto) }}
            </p>
            <span class="text-[11px] text-slate-500">
              {{ selectedTripMetrics.totalAbastecimentos }} abast. · {{ formatDecimal(selectedTripMetrics.totalLitros, 1) }} L
            </span>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Consumo</span>
            <p class="mt-0.5 text-lg font-extrabold text-emerald-300">
              {{ selectedTripMetrics.mediaKmPorL !== null ? `${formatDecimal(selectedTripMetrics.mediaKmPorL, 2)} km/L` : '—' }}
            </p>
            <span class="text-[11px] text-slate-500">
              {{ selectedTripMetrics.custoPorKm !== null ? `R$ ${formatDecimal(selectedTripMetrics.custoPorKm, 2)}/km` : 'Aguardando km' }}
            </span>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Progresso</span>
            <p class="mt-0.5 text-lg font-extrabold text-amber-300">
              {{ selectedTripMetrics.paradasConcluidas }}/{{ selectedTripMetrics.totalParadas }}
            </p>
            <span class="text-[11px] text-slate-500">
              paradas · checklist {{ selectedTripMetrics.checklistConcluidos }}/{{ selectedTripMetrics.totalChecklist }}
            </span>
          </div>
        </section>

        <!-- Abas internas: Roadbook | Checklist | Abastecimentos -->
        <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900 border border-slate-800">
          <button
            type="button"
            class="min-h-11 rounded-xl text-xs font-bold transition"
            :class="activeTab === 'roadbook' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'roadbook'"
          >
            Roadbook ({{ selectedTripStops.length }})
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl text-xs font-bold transition"
            :class="activeTab === 'checklist' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'checklist'"
          >
            Checklist ({{ selectedTripMetrics.checklistConcluidos }}/{{ selectedTripMetrics.totalChecklist }})
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl text-xs font-bold transition"
            :class="activeTab === 'abastecimentos' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'abastecimentos'"
          >
            Postos ({{ selectedTripEntries.length }})
          </button>
        </div>

        <div v-if="loadingDetails" class="py-6 flex justify-center">
          <LoaderCircle class="w-6 h-6 text-cyan-400 animate-spin" />
        </div>

        <!-- ABA 1: ROADBOOK DE PARADAS -->
        <section v-else-if="activeTab === 'roadbook'" class="space-y-3">
          <button
            v-if="!showAddStop"
            type="button"
            :disabled="!isOnline"
            class="w-full min-h-12 px-4 rounded-xl bg-slate-900 border border-dashed border-slate-700 hover:border-cyan-400 text-cyan-300 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="showAddStop = true"
          >
            <Plus class="w-4 h-4" />
            Adicionar parada ao roadbook
          </button>

          <form
            v-else
            class="rounded-2xl bg-slate-900 border border-cyan-500/40 p-4 space-y-3"
            @submit.prevent="handleAddStop"
          >
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                Nova Parada
              </h3>
              <button type="button" class="text-slate-400 p-1" @click="showAddStop = false">
                <X class="w-4 h-4" />
              </button>
            </div>

            <input
              v-model="stopTitulo"
              type="text"
              required
              placeholder="Ex.: Posto Serra Azul / Mirante"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />

            <div class="grid grid-cols-2 gap-2.5">
              <select
                v-model="stopTipo"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
              >
                <option v-for="opt in TRIP_STOP_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>

              <input
                v-model="stopKmStr"
                type="text"
                inputmode="numeric"
                placeholder="Km previsto (opc.)"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
              />
            </div>

            <input
              v-model="stopObs"
              type="text"
              placeholder="Observação rápida (opcional)"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />

            <button
              type="submit"
              :disabled="savingStop || !stopTitulo.trim()"
              class="w-full min-h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs uppercase tracking-wider"
            >
              {{ savingStop ? 'Salvando...' : 'Salvar parada' }}
            </button>
          </form>

          <div
            v-if="selectedTripStops.length === 0"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
          >
            Nenhuma parada cadastrada neste roadbook ainda.
          </div>

          <ul v-else class="space-y-2.5">
            <li
              v-for="(stop, idx) in selectedTripStops"
              :key="stop.id"
              class="rounded-2xl bg-slate-900 border p-3.5 space-y-2"
              :class="stop.checkin_em ? 'border-emerald-500/40' : 'border-slate-800'"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-start gap-2.5 min-w-0">
                  <span
                    class="w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5"
                    :class="stop.checkin_em ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-950 border border-slate-700 text-slate-300'"
                  >
                    {{ idx + 1 }}
                  </span>
                  <div class="min-w-0">
                    <p class="text-sm font-bold text-slate-100">
                      {{ stop.titulo }}
                    </p>
                    <p class="text-[11px] text-slate-400">
                      {{ getStopTypeLabel(stop.tipo) }}
                      <span v-if="stop.km_previsto !== null" class="tabular-nums">
                        · Km prev. {{ stop.km_previsto.toLocaleString('pt-BR') }}
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  class="text-slate-500 hover:text-red-400 p-1.5"
                  aria-label="Remover parada"
                  @click="deleteStop(stop)"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>

              <p v-if="stop.observacoes" class="text-xs text-slate-400">
                {{ stop.observacoes }}
              </p>

              <!-- Confirmação rápida de check-in com odômetro -->
              <div
                v-if="checkinModalStopId === stop.id"
                class="rounded-xl bg-slate-950 border border-cyan-500/40 p-2.5 space-y-2"
              >
                <input
                  v-model="checkinOdoStr"
                  type="text"
                  inputmode="numeric"
                  placeholder="Odômetro atual (km, opcional)"
                  class="w-full min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
                />
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                    @click="checkinModalStopId = null"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    :disabled="checkingInId === stop.id"
                    class="min-h-10 rounded-lg bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1"
                    @click="handleToggleCheckin(stop.id, true)"
                  >
                    <Navigation class="w-3.5 h-3.5" />
                    Confirmar check-in
                  </button>
                </div>
              </div>

              <div v-else class="flex items-center justify-between gap-2 pt-0.5">
                <div v-if="stop.checkin_em" class="text-[11px] text-emerald-300 font-semibold tabular-nums">
                  ✓ Check-in: {{ formatDateTime(stop.checkin_em) }}
                  <span v-if="stop.checkin_odo_km !== null">
                    · {{ stop.checkin_odo_km.toLocaleString('pt-BR') }} km
                  </span>
                </div>
                <span v-else class="text-[11px] text-slate-500">
                  Aguardando passagem
                </span>

                <button
                  type="button"
                  :disabled="checkingInId === stop.id"
                  class="min-h-10 px-3 rounded-xl border text-xs font-bold transition"
                  :class="
                    stop.checkin_em
                      ? 'bg-slate-950 border-slate-700 text-slate-300'
                      : 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/25'
                  "
                  @click="handleToggleCheckin(stop.id, Boolean(stop.checkin_em))"
                >
                  {{ stop.checkin_em ? 'Desfazer check-in' : 'Fazer check-in' }}
                </button>
              </div>
            </li>
          </ul>
        </section>

        <!-- ABA 2: CHECKLIST DE PREPARAÇÃO -->
        <section v-else-if="activeTab === 'checklist'" class="space-y-3">
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-slate-200">Progresso do checklist</span>
              <span class="font-extrabold text-cyan-300 tabular-nums">
                {{ selectedTripMetrics.checklistPercent }}%
              </span>
            </div>
            <div class="h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                class="h-full rounded-full bg-emerald-400 transition-all"
                :style="{ width: `${selectedTripMetrics.checklistPercent}%` }"
              />
            </div>
          </div>

          <button
            v-if="selectedTripChecklist.length === 0"
            type="button"
            :disabled="savingChecklist || !isOnline"
            class="w-full min-h-12 px-4 rounded-xl bg-cyan-500/15 border border-cyan-400/50 text-cyan-200 font-bold text-xs flex items-center justify-center gap-2"
            @click="handleLoadPresetChecklist"
          >
            <ListChecks class="w-4 h-4" />
            Carregar checklist sugerido ({{ activeVehicle.tipo === 'carro' ? 'Carro' : 'Moto' }})
          </button>

          <form class="flex gap-2" @submit.prevent="handleAddChecklist">
            <input
              v-model="newCheckTitulo"
              type="text"
              placeholder="Novo item do checklist..."
              class="flex-1 min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <select
              v-model="newCheckCategoria"
              class="min-h-12 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option v-for="cat in TRIP_CHECKLIST_CATEGORY_OPTIONS" :key="cat.value" :value="cat.value">
                {{ cat.label }}
              </option>
            </select>
            <button
              type="submit"
              :disabled="savingChecklist || !newCheckTitulo.trim()"
              class="min-h-12 min-w-12 px-3 rounded-xl bg-cyan-400 text-slate-950 font-extrabold flex items-center justify-center disabled:opacity-45"
              aria-label="Adicionar item ao checklist"
            >
              <Plus class="w-5 h-5" />
            </button>
          </form>

          <ul v-if="selectedTripChecklist.length > 0" class="space-y-2">
            <li
              v-for="item in selectedTripChecklist"
              :key="item.id"
              class="rounded-2xl bg-slate-900 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <button
                type="button"
                class="flex-1 min-h-10 flex items-center gap-3 text-left"
                @click="toggleChecklistItem(item)"
              >
                <span
                  class="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition"
                  :class="
                    item.concluido
                      ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                      : 'bg-slate-950 border-slate-600 text-transparent'
                  "
                >
                  <Check class="w-4 h-4" />
                </span>
                <div class="min-w-0">
                  <span
                    class="block text-sm font-semibold"
                    :class="item.concluido ? 'line-through text-slate-500' : 'text-slate-100'"
                  >
                    {{ item.titulo }}
                  </span>
                  <span class="block text-[10px] uppercase tracking-wider text-slate-500">
                    {{ getChecklistCategoryLabel(item.categoria) }}
                  </span>
                </div>
              </button>

              <button
                type="button"
                class="text-slate-500 hover:text-red-400 p-1.5 shrink-0"
                aria-label="Remover item"
                @click="deleteChecklistItem(item)"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </li>
          </ul>
        </section>

        <!-- ABA 3: ABASTECIMENTOS VINCULADOS -->
        <section v-else class="space-y-3">
          <button
            type="button"
            class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            @click="openFuelForTrip"
          >
            <Fuel class="w-4 h-4" />
            Registrar abastecimento nesta viagem
          </button>

          <div
            v-if="selectedTripEntries.length === 0"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
          >
            Nenhum abastecimento vinculado a esta viagem ainda.
          </div>

          <ul v-else class="space-y-2.5">
            <li
              v-for="entry in selectedTripEntries"
              :key="entry.id"
              class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 flex items-center justify-between gap-3"
            >
              <div class="min-w-0 space-y-0.5">
                <p class="text-xs text-slate-400 tabular-nums">
                  {{ formatDateTime(entry.data_hora) }}
                </p>
                <p class="text-sm font-bold text-slate-100 truncate">
                  {{ entry.posto_nome || 'Posto não informado' }}
                </p>
                <p class="text-xs text-slate-300 tabular-nums">
                  {{ entry.litros !== null ? `${formatDecimal(Number(entry.litros), 2)} L` : '—' }}
                  · {{ entry.odo_km !== null ? `${entry.odo_km.toLocaleString('pt-BR')} km` : 'Sem odo' }}
                  <span v-if="getFuelTypeLabel(entry.tipo_combustivel)" class="text-cyan-300">
                    · {{ getFuelTypeLabel(entry.tipo_combustivel) }}
                  </span>
                </p>
              </div>
              <div class="text-right shrink-0 space-y-1">
                <span class="block text-sm font-extrabold text-cyan-300 tabular-nums">
                  {{ currencyFormatter.format(Number(entry.valor_pago)) }}
                </span>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-bold text-slate-300"
                  @click="openEditFuelFromTrip(entry)"
                >
                  Editar
                </button>
              </div>
            </li>
          </ul>
        </section>
      </template>

      <!-- MODO LISTA DE VIAGENS -->
      <template v-else>
        <div class="flex items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-extrabold text-slate-50">
              Diário de Viagem
            </h1>
            <p class="text-xs text-slate-400">
              Roteiros, paradas e gastos de {{ activeVehicle.apelido }}
            </p>
          </div>
          <button
            type="button"
            :disabled="!isOnline"
            class="min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 transition disabled:opacity-45"
            @click="openNewTripForm"
          >
            <Plus class="w-4 h-4" />
            Nova Viagem
          </button>
        </div>

        <!-- Viagem em andamento -->
        <section
          v-if="activeTrip"
          class="rounded-2xl bg-cyan-500/10 border border-cyan-400/60 p-4 space-y-3"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-0.5 min-w-0">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                Viagem em andamento
              </span>
              <h2 class="text-lg font-extrabold text-slate-50 truncate">
                {{ activeTrip.titulo }}
              </h2>
              <p v-if="activeTrip.origem || activeTrip.destino" class="text-xs text-slate-300">
                {{ activeTrip.origem || 'Origem' }} → {{ activeTrip.destino || 'Destino' }}
              </p>
            </div>
            <Compass class="w-6 h-6 text-cyan-300 shrink-0" />
          </div>

          <div class="flex items-center justify-between text-xs text-slate-300 tabular-nums">
            <span>
              {{ entriesForTrip(activeTrip.id).length }} abastecimento(s) vinculado(s)
            </span>
            <span v-if="activeTrip.odo_inicio !== null">
              Início: {{ activeTrip.odo_inicio.toLocaleString('pt-BR') }} km
            </span>
          </div>

          <button
            type="button"
            class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
            @click="openTripDetail(activeTrip.id)"
          >
            Abrir Roadbook
            <ChevronRight class="w-4 h-4" />
          </button>
        </section>

        <div v-if="loading && trips.length === 0" class="py-12 flex justify-center">
          <LoaderCircle class="w-7 h-7 text-cyan-400 animate-spin" />
        </div>

        <section
          v-else-if="trips.length === 0"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-3"
        >
          <MapPin class="w-8 h-8 text-cyan-400 mx-auto" />
          <div class="space-y-1">
            <h2 class="text-base font-extrabold text-slate-50">
              Nenhuma viagem para {{ activeVehicle.apelido }}
            </h2>
            <p class="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
              Crie um roteiro com paradas, checklist de preparação e acompanhe quanto a viagem custou do início ao fim.
            </p>
          </div>
          <button
            type="button"
            :disabled="!isOnline"
            class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="openNewTripForm"
          >
            <Plus class="w-4 h-4" />
            Planejar primeira viagem
          </button>
        </section>

        <!-- Planejadas -->
        <section v-if="plannedTrips.length > 0" class="space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-400">
            Planejadas ({{ plannedTrips.length }})
          </h2>
          <button
            v-for="trip in plannedTrips"
            :key="trip.id"
            type="button"
            class="w-full text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-4 flex items-center justify-between gap-3 transition"
            @click="openTripDetail(trip.id)"
          >
            <div class="min-w-0 space-y-1">
              <span class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase bg-amber-500/15 border-amber-400/40 text-amber-300">
                Planejada
              </span>
              <p class="text-sm font-extrabold text-slate-50 truncate">{{ trip.titulo }}</p>
              <p class="text-xs text-slate-400 truncate">
                {{ trip.origem || 'Origem' }} → {{ trip.destino || 'Destino' }}
                <span v-if="trip.km_estimado"> · ~{{ trip.km_estimado.toLocaleString('pt-BR') }} km</span>
              </p>
            </div>
            <ChevronRight class="w-4 h-4 text-slate-500 shrink-0" />
          </button>
        </section>

        <!-- Concluídas -->
        <section v-if="completedTrips.length > 0" class="space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-400">
            Concluídas ({{ completedTrips.length }})
          </h2>
          <button
            v-for="trip in completedTrips"
            :key="trip.id"
            type="button"
            class="w-full text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-600 p-4 flex items-center justify-between gap-3 transition"
            @click="openTripDetail(trip.id)"
          >
            <div class="min-w-0 space-y-1">
              <span class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase bg-emerald-500/15 border-emerald-400/40 text-emerald-300">
                Concluída
              </span>
              <p class="text-sm font-extrabold text-slate-50 truncate">{{ trip.titulo }}</p>
              <p class="text-xs text-slate-400 truncate tabular-nums">
                {{ trip.origem || 'Origem' }} → {{ trip.destino || 'Destino' }}
                · {{ entriesForTrip(trip.id).length }} abast.
              </p>
            </div>
            <ChevronRight class="w-4 h-4 text-slate-500 shrink-0" />
          </button>
        </section>
      </template>
    </template>

    <!-- Modal Nova Viagem -->
    <Teleport to="body">
      <div
        v-if="showNewTripModal"
        class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="Nova Viagem"
      >
        <form
          class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl"
          @submit.prevent="handleCreateTrip"
        >
          <div class="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 class="text-lg font-extrabold text-slate-50">Nova Viagem</h2>
            <button
              type="button"
              class="min-h-10 min-w-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center"
              @click="showNewTripModal = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="space-y-3">
            <div class="space-y-1">
              <label for="trip-title" class="block text-xs font-semibold text-slate-300">
                Título da viagem *
              </label>
              <input
                id="trip-title"
                v-model="newTitulo"
                type="text"
                required
                placeholder="Ex.: Pantanal · Fim de semana"
                class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="trip-origin" class="block text-xs font-semibold text-slate-300">
                  Origem
                </label>
                <input
                  id="trip-origin"
                  v-model="newOrigem"
                  type="text"
                  placeholder="Ex.: Campo Grande"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div class="space-y-1">
                <label for="trip-dest" class="block text-xs font-semibold text-slate-300">
                  Destino
                </label>
                <input
                  id="trip-dest"
                  v-model="newDestino"
                  type="text"
                  placeholder="Ex.: Bonito"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div class="space-y-1">
              <label for="trip-km" class="block text-xs font-semibold text-slate-300">
                Distância estimada (km, opcional)
              </label>
              <input
                id="trip-km"
                v-model="newKmEstimadoStr"
                type="text"
                inputmode="numeric"
                placeholder="Ex.: 620"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
              />
            </div>

            <div class="space-y-1">
              <label for="trip-obs" class="block text-xs font-semibold text-slate-300">
                Observações
              </label>
              <input
                id="trip-obs"
                v-model="newObs"
                type="text"
                placeholder="Ex.: Rodar em dupla, levar capa de chuva"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <label class="flex items-center gap-2.5 min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                v-model="newIncludePreset"
                type="checkbox"
                class="w-4 h-4 accent-cyan-400 rounded"
              />
              <span class="text-xs font-semibold text-slate-200">
                Adicionar checklist sugerido ({{ activeVehicle?.tipo === 'carro' ? 'Carro' : 'Moto' }})
              </span>
            </label>
          </div>

          <button
            type="submit"
            :disabled="creatingTrip || !newTitulo.trim()"
            class="w-full min-h-13 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-45"
          >
            <LoaderCircle v-if="creatingTrip" class="w-4 h-4 animate-spin" />
            {{ creatingTrip ? 'Criando...' : 'Criar Viagem' }}
          </button>
        </form>
      </div>
    </Teleport>

    <FuelEntryModal
      v-model="isFuelModalOpen"
      :editing-entry="editingEntry"
      :default-trip-id="selectedTrip?.id ?? null"
      @saved="handleFuelSavedFromTrip"
    />
  </div>
</template>
