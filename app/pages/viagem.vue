<script setup lang="ts">
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Flag,
  Fuel,
  Image as ImageIcon,
  ListChecks,
  LoaderCircle,
  MapPin,
  Navigation,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-vue-next'
import TripAiPlannerModal from '~/components/trips/TripAiPlannerModal.vue'
import TripAlbumTab from '~/components/trips/TripAlbumTab.vue'
import TripExpensesTab from '~/components/trips/TripExpensesTab.vue'
import TripRouteConditionsModal from '~/components/trips/TripRouteConditionsModal.vue'
import TripShareCardModal from '~/components/trips/TripShareCardModal.vue'
import TripStoryModal from '~/components/trips/TripStoryModal.vue'
import type { ProcessedFuelPhoto } from '~/composables/useImageExif'
import type { InitialTripStopInput } from '~/composables/useTrips'
import { parsePtBrNumber, type FuelEntryRecord } from '~/utils/fuelCalculations'
import {
  buildOfflineStopGpsLinks,
  isShortGoogleMapsUrl,
  parseGoogleMapsPointInput,
  type OfflineStopGpsLinks,
} from '~/utils/tripOfflineGps'
import type { RouteSegmentStatus } from '~/utils/tripRouteConditions'
import {
  TRIP_CHECKLIST_CATEGORY_OPTIONS,
  TRIP_STOP_TYPE_OPTIONS,
  analyzeRoadbookAutonomy,
  buildGoogleMapsDayRouteUrl,
  buildNextStopNavigation,
  buildPrimaryGoogleMapsRoute,
  calculateTripMetrics,
  extractIsoDate,
  formatTripIsoDateBr,
  getChecklistCategoryLabel,
  getStopTypeLabel,
  getTripDateRangeSummary,
  getTripStatusLabel,
  groupStopsByDay,
  resolveStopDateIso,
  resolveTripDayDateIso,
  type TripChecklistCategory,
  type TripRecord,
  type TripStopRecord,
  type TripStopType,
} from '~/utils/tripHelpers'

const route = useRoute()
const router = useRouter()
const { activeVehicle } = useActiveVehicle()
const { isOnline } = useNetworkStatus()
const { processImageFile, revokePhotoPreview } = useImageExif()
const { combinedEntries, summary, fetchEntries } = useFuelStats()
const {
  pendingTripCount,
  syncing: syncingTripQueue,
  hasPendingCheckin,
  getPendingPhotosForTrip,
  syncPendingTripActions,
} = useTripQueue()
const {
  trips,
  activeTrip,
  stopsByTrip,
  checklistsByTrip,
  photosByTrip,
  expensesByTrip,
  routeReportsByTrip,
  offlineReadyByTrip,
  signedPhotoUrls,
  loading,
  loadingDetails,
  error,
  fetchTrips,
  fetchTripDetails,
  createTrip,
  updateTrip,
  startTrip,
  finishTrip,
  deleteTrip,
  addStop,
  updateStop,
  reorderStopInDay,
  toggleStopCheckin,
  saveStopRelato,
  addTripPhotos,
  deleteStop,
  addChecklistItem,
  applyDefaultChecklistPreset,
  toggleChecklistItem,
  deleteChecklistItem,
} = useTrips()

const selectedTripId = ref<string | null>(
  typeof route.query.id === 'string' && route.query.id.trim() ? route.query.id.trim() : null,
)
const activeTab = ref<'roadbook' | 'album' | 'gastos' | 'checklist'>('roadbook')

// Modal Nova Viagem (com paradas intermediárias por dia)
const showNewTripModal = ref(false)
const newTitulo = ref('')
const newOrigem = ref('')
const newDestino = ref('')
const newDataPrevistaInicio = ref('')
const newDataPrevistaFim = ref('')
const newKmEstimadoStr = ref('')
const newObs = ref('')
const newIncludePreset = ref(true)
const newIntermediateStops = ref<Array<{ titulo: string; tipo: TripStopType; diaNumero: number }>>([])
const creatingTrip = ref(false)

// Modal Editar Viagem (datas, título, rota, km e observações)
const showEditTripModal = ref(false)
const editTitulo = ref('')
const editOrigem = ref('')
const editDestino = ref('')
const editDataPrevistaInicio = ref('')
const editDataPrevistaFim = ref('')
const editKmEstimadoStr = ref('')
const editObs = ref('')
const savingEditTrip = ref(false)

// Ações de ciclo de vida + Share Card
const showOdoPrompt = ref<'start' | 'finish' | null>(null)
const lifecycleOdoStr = ref('')
const changingStatus = ref(false)
const confirmDeleteTrip = ref(false)
const deletingTrip = ref(false)
const showShareModal = ref(false)
const showStoryModal = ref(false)
const showAiPlannerModal = ref(false)
const showRouteConditionsModal = ref(false)
const refreshingOffline = ref(false)
const listDeleteTripId = ref<string | null>(null)
const deletingListTripId = ref<string | null>(null)

// Formulário de parada (Adicionar ou Editar)
const showStopForm = ref(false)
const editingStopId = ref<string | null>(null)
const stopTitulo = ref('')
const stopTipo = ref<TripStopType>('parada')
const stopDiaNumero = ref(1)
const stopDataPrevista = ref('')
const stopHorarioPrevisto = ref('')
const stopKmStr = ref('')
const stopLocalBusca = ref('')
const stopObs = ref('')
const stopGpsInput = ref('')
const stopResolvedCoords = ref<{ latitude: number; longitude: number } | null>(null)
const resolvingStopGps = ref(false)
const stopGpsError = ref<string | null>(null)
const savingStop = ref(false)

// Check-in de parada (com múltiplas fotos e relato opcional)
const checkinModalStopId = ref<string | null>(null)
const checkinEditMode = ref<'checkin' | 'supplement'>('checkin')
const checkinOdoStr = ref('')
const checkinPhotos = ref<ProcessedFuelPhoto[]>([])
const checkinLegenda = ref('')
const checkinRelato = ref('')
const checkinCameraInputRef = ref<HTMLInputElement | null>(null)
const checkinGalleryInputRef = ref<HTMLInputElement | null>(null)
const checkingInId = ref<string | null>(null)
const pendingStopBlobUrls = ref<Record<string, string>>({})

// Formulário de checklist
const newCheckTitulo = ref('')
const newCheckCategoria = ref<TripChecklistCategory>('moto_veiculo')
const savingChecklist = ref(false)

// Modal de abastecimento vinculado à viagem
const isFuelModalOpen = ref(false)
const editingEntry = ref<FuelEntryRecord | null>(null)

const feedbackMsg = ref<string | null>(null)
const actionError = ref<string | null>(null)

function clearCheckinPhoto() {
  for (const ph of checkinPhotos.value) {
    revokePhotoPreview(ph.previewUrl)
  }
  checkinPhotos.value = []
}

function removeCheckinPhotoAt(index: number) {
  const [removed] = checkinPhotos.value.splice(index, 1)
  if (removed) {
    revokePhotoPreview(removed.previewUrl)
  }
}

function isExternalHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

const copiedStopAction = ref<{ stopId: string; kind: 'gps' | 'link' } | null>(null)
let copiedStopLinkTimer: ReturnType<typeof setTimeout> | null = null

function getStopCopyableGpsText(stop: TripStopRecord): string {
  if (
    typeof stop.latitude === 'number' &&
    Number.isFinite(stop.latitude) &&
    typeof stop.longitude === 'number' &&
    Number.isFinite(stop.longitude)
  ) {
    return `${stop.latitude},${stop.longitude}`
  }
  return stop.local_busca?.trim() || stop.titulo.trim()
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback via textarea para WebViews/navegadores mobile restritos
    }
  }
  if (typeof document === 'undefined') {
    return false
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '-9999px'
  textarea.style.fontSize = '16px'
  document.body.appendChild(textarea)
  try {
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}

async function handleCopyStopAction(stop: TripStopRecord, kind: 'gps' | 'link') {
  const isGps = kind === 'gps'
  const text = isGps ? getStopCopyableGpsText(stop) : getStopGpsLinks(stop).webGoogleMapsUrl
  const ok = await copyTextToClipboard(text)
  if (!ok) {
    actionError.value = isGps
      ? 'Não foi possível copiar a coordenada automaticamente neste navegador.'
      : 'Não foi possível copiar o link automaticamente neste navegador.'
    return
  }
  if (copiedStopLinkTimer) {
    clearTimeout(copiedStopLinkTimer)
  }
  copiedStopAction.value = { stopId: stop.id, kind }
  copiedStopLinkTimer = setTimeout(() => {
    if (copiedStopAction.value?.stopId === stop.id && copiedStopAction.value.kind === kind) {
      copiedStopAction.value = null
    }
    copiedStopLinkTimer = null
  }, 2200)
  feedbackMsg.value = isGps
    ? getStopGpsLinks(stop).hasCoordinates
      ? `GPS de "${stop.titulo}" (${text}) copiado — cole na lupa do Maps ou Waze!`
      : `Endereço de "${stop.titulo}" copiado — cole na lupa do Maps ou Waze!`
    : `Link de navegação de "${stop.titulo}" copiado!`
}

onBeforeUnmount(() => {
  clearCheckinPhoto()
  if (import.meta.client) {
    for (const url of Object.values(pendingStopBlobUrls.value)) {
      URL.revokeObjectURL(url)
    }
  }
  if (copiedStopLinkTimer) {
    clearTimeout(copiedStopLinkTimer)
    copiedStopLinkTimer = null
  }
})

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
    showStopForm.value = false
    editingStopId.value = null
    checkinModalStopId.value = null
    clearCheckinPhoto()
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

const groupedStopsByDay = computed(() => {
  return groupStopsByDay(selectedTripStops.value)
})

const selectedTripChecklist = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return checklistsByTrip.value[selectedTrip.value.id] ?? []
})

const selectedTripPhotos = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return photosByTrip.value[selectedTrip.value.id] ?? []
})

const pendingPhotosForSelectedTrip = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return getPendingPhotosForTrip(selectedTrip.value.id)
})

watch(
  pendingPhotosForSelectedTrip,
  (items) => {
    if (!import.meta.client) {
      return
    }
    const next: Record<string, string> = {}
    const activeIds = new Set(items.map((i) => i.id))
    for (const [id, url] of Object.entries(pendingStopBlobUrls.value)) {
      if (!activeIds.has(id)) {
        URL.revokeObjectURL(url)
      } else {
        next[id] = url
      }
    }
    for (const item of items) {
      if (!next[item.id] && item.photoBlob) {
        next[item.id] = URL.createObjectURL(item.photoBlob)
      }
    }
    pendingStopBlobUrls.value = next
  },
  { immediate: true },
)

const selectedTripExpenses = computed(() => {
  if (!selectedTrip.value) {
    return []
  }
  return expensesByTrip.value[selectedTrip.value.id] ?? []
})

const selectedTripRouteReports = computed(() => {
  if (!selectedTrip.value) {
    return {}
  }
  return routeReportsByTrip.value[selectedTrip.value.id] ?? {}
})

const latestRouteAlertStatus = computed<RouteSegmentStatus | null>(() => {
  const reports = Object.values(selectedTripRouteReports.value)
  if (reports.length === 0) {
    return null
  }
  if (reports.some((r) => r.overall_status === 'interditado')) {
    return 'interditado'
  }
  if (reports.some((r) => r.overall_status === 'atencao')) {
    return 'atencao'
  }
  return 'normal'
})

const selectedTripGpsCount = computed(() => {
  const total = selectedTripStops.value.length
  const withGps = selectedTripStops.value.filter(
    (s) => s.latitude != null && s.longitude != null,
  ).length
  return { withGps, total }
})

const isSelectedTripOfflineReady = computed(() => {
  return Boolean(selectedTrip.value && offlineReadyByTrip.value[selectedTrip.value.id])
})

const nextUncheckedStop = computed<TripStopRecord | null>(() => {
  const ordered = groupStopsByDay(selectedTripStops.value).flatMap((g) => g.stops)
  if (ordered.length === 0) {
    return null
  }
  return (
    ordered.find((s) => !s.checkin_em && s.tipo !== 'saida') ??
    ordered.find((s) => !s.checkin_em) ??
    ordered[ordered.length - 1] ??
    null
  )
})

const nextStopOfflineLinks = computed(() => {
  if (!nextUncheckedStop.value) {
    return null
  }
  return buildOfflineStopGpsLinks(nextUncheckedStop.value)
})

const stopGpsLinksById = computed<Record<string, OfflineStopGpsLinks>>(() => {
  const map: Record<string, OfflineStopGpsLinks> = {}
  for (const stop of selectedTripStops.value) {
    map[stop.id] = buildOfflineStopGpsLinks(stop)
  }
  return map
})

function getStopGpsLinks(stop: TripStopRecord): OfflineStopGpsLinks {
  return stopGpsLinksById.value[stop.id] ?? buildOfflineStopGpsLinks(stop)
}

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
    selectedTripExpenses.value,
  )
})

const selectedTripDateSummary = computed(() => {
  if (!selectedTrip.value) {
    return null
  }
  return getTripDateRangeSummary(selectedTrip.value, selectedTripStops.value)
})

function getTripCardDates(trip: TripRecord) {
  return getTripDateRangeSummary(trip, stopsByTrip.value[trip.id] ?? [])
}

function getCountdownBadgeClass(tone: 'emerald' | 'amber' | 'cyan' | null): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
    case 'amber':
      return 'bg-amber-500/20 border-amber-400/60 text-amber-200'
    default:
      return 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
  }
}

const safeAutonomyKm = computed<number | null>(() => {
  const v = activeVehicle.value
  const avg = summary.value.mediaGeralKmPorL
  if (!v || !avg || avg <= 0) {
    return null
  }
  const usableLiters = Math.max(
    1,
    Number(v.capacidade_tanque_litros) - Number(v.reserva_litros ?? 0),
  )
  return usableLiters * avg
})

const autonomyAlerts = computed(() => {
  return analyzeRoadbookAutonomy(selectedTripStops.value, safeAutonomyKm.value)
})

const primaryMapsRoute = computed(() => {
  if (!selectedTrip.value) {
    return null
  }
  return buildPrimaryGoogleMapsRoute(selectedTrip.value, selectedTripStops.value)
})

const nextStopNav = computed(() => {
  if (!selectedTrip.value) {
    return null
  }
  return buildNextStopNavigation(selectedTrip.value, selectedTripStops.value)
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

function photosForStop(stopId: string) {
  return selectedTripPhotos.value.filter((p) => p.parada_id === stopId)
}

function pendingPhotosForStop(stopId: string) {
  return pendingPhotosForSelectedTrip.value.filter((p) => {
    const targetStopId = p.actionType === 'stop_checkin' ? p.stopId : p.paradaId
    return targetStopId === stopId && Boolean(pendingStopBlobUrls.value[p.id])
  })
}

function openNewTripForm() {
  newTitulo.value = ''
  newOrigem.value = ''
  newDestino.value = ''
  newDataPrevistaInicio.value = ''
  newDataPrevistaFim.value = ''
  newKmEstimadoStr.value = ''
  newObs.value = ''
  newIncludePreset.value = true
  newIntermediateStops.value = []
  actionError.value = null
  showNewTripModal.value = true
}

function openEditTripForm() {
  if (!selectedTrip.value) {
    return
  }
  editTitulo.value = selectedTrip.value.titulo
  editOrigem.value = selectedTrip.value.origem ?? ''
  editDestino.value = selectedTrip.value.destino ?? ''
  editDataPrevistaInicio.value = extractIsoDate(selectedTrip.value.data_prevista_inicio) ?? ''
  editDataPrevistaFim.value = extractIsoDate(selectedTrip.value.data_prevista_fim) ?? ''
  editKmEstimadoStr.value =
    selectedTrip.value.km_estimado !== null ? String(selectedTrip.value.km_estimado) : ''
  editObs.value = selectedTrip.value.observacoes ?? ''
  actionError.value = null
  showEditTripModal.value = true
}

async function handleSaveEditTrip() {
  if (!selectedTrip.value || !editTitulo.value.trim()) {
    return
  }
  actionError.value = null
  savingEditTrip.value = true
  try {
    const kmParsed = parsePtBrNumber(editKmEstimadoStr.value)
    await updateTrip(selectedTrip.value.id, {
      titulo: editTitulo.value,
      origem: editOrigem.value,
      destino: editDestino.value,
      dataPrevistaInicio: editDataPrevistaInicio.value.trim() || null,
      dataPrevistaFim: editDataPrevistaFim.value.trim() || null,
      kmEstimado: kmParsed !== null && kmParsed >= 0 ? Math.round(kmParsed) : null,
      observacoes: editObs.value,
    })
    showEditTripModal.value = false
    feedbackMsg.value = 'Dados e datas da viagem atualizados.'
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar viagem.'
  } finally {
    savingEditTrip.value = false
  }
}

function openAiPlannerFromNewModal() {
  showNewTripModal.value = false
  showAiPlannerModal.value = true
}

function handleAiTripCreated(created: TripRecord) {
  feedbackMsg.value = `Viagem "${created.titulo}" montada com IA!`
  openTripDetail(created.id)
}

async function handleDeleteTripFromList(trip: TripRecord) {
  if (deletingListTripId.value) {
    return
  }
  deletingListTripId.value = trip.id
  actionError.value = null
  try {
    await deleteTrip(trip)
    listDeleteTripId.value = null
    feedbackMsg.value = `Viagem "${trip.titulo}" excluída.`
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao excluir viagem.'
  } finally {
    deletingListTripId.value = null
  }
}

function addIntermediateStopDraft() {
  const lastDay =
    newIntermediateStops.value.length > 0
      ? newIntermediateStops.value[newIntermediateStops.value.length - 1]!.diaNumero
      : 1
  newIntermediateStops.value.push({
    titulo: '',
    tipo: 'parada',
    diaNumero: lastDay,
  })
}

function removeIntermediateStopDraft(idx: number) {
  newIntermediateStops.value.splice(idx, 1)
}

async function handleCreateTrip() {
  if (!activeVehicle.value || !newTitulo.value.trim()) {
    return
  }
  actionError.value = null
  creatingTrip.value = true
  try {
    const kmParsed = parsePtBrNumber(newKmEstimadoStr.value)
    const initialStops: InitialTripStopInput[] = newIntermediateStops.value
      .filter((s) => s.titulo.trim().length > 0)
      .map((s) => ({
        titulo: s.titulo.trim(),
        tipo: s.tipo,
        diaNumero: s.diaNumero,
      }))

    const created = await createTrip({
      veiculoId: activeVehicle.value.id,
      vehicleType: activeVehicle.value.tipo,
      titulo: newTitulo.value,
      origem: newOrigem.value,
      destino: newDestino.value,
      dataPrevistaInicio: newDataPrevistaInicio.value.trim() || null,
      dataPrevistaFim: newDataPrevistaFim.value.trim() || null,
      kmEstimado: kmParsed !== null && kmParsed >= 0 ? Math.round(kmParsed) : null,
      observacoes: newObs.value,
      includeDefaultChecklist: newIncludePreset.value,
      initialStops,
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
      feedbackMsg.value = isOnline.value
        ? 'Viagem iniciada! Novos abastecimentos serão vinculados automaticamente.'
        : 'Viagem iniciada offline — será sincronizada ao reconectar.'
    } else {
      await finishTrip(selectedTrip.value, odoVal)
      feedbackMsg.value = isOnline.value
        ? 'Viagem concluída e registrada no histórico.'
        : 'Viagem concluída offline — será sincronizada ao reconectar.'
      showShareModal.value = true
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

function openAddStopForm() {
  editingStopId.value = null
  stopTitulo.value = ''
  stopTipo.value = 'parada'
  const lastDay =
    groupedStopsByDay.value.length > 0
      ? groupedStopsByDay.value[groupedStopsByDay.value.length - 1]!.dayNumber
      : 1
  stopDiaNumero.value = lastDay
  stopDataPrevista.value = ''
  stopHorarioPrevisto.value = ''
  stopKmStr.value = ''
  stopLocalBusca.value = ''
  stopObs.value = ''
  stopGpsInput.value = ''
  stopResolvedCoords.value = null
  stopGpsError.value = null
  showStopForm.value = true
}

function openEditStopForm(stop: TripStopRecord) {
  editingStopId.value = stop.id
  stopTitulo.value = stop.titulo
  stopTipo.value = stop.tipo as TripStopType
  stopDiaNumero.value = stop.dia_numero || 1
  stopDataPrevista.value = extractIsoDate(stop.data_prevista) ?? ''
  stopHorarioPrevisto.value = stop.horario_previsto ?? ''
  stopKmStr.value = stop.km_previsto !== null ? String(stop.km_previsto) : ''
  stopLocalBusca.value = stop.local_busca ?? ''
  stopObs.value = stop.observacoes ?? ''
  if (stop.latitude != null && stop.longitude != null) {
    stopGpsInput.value = `${stop.latitude}, ${stop.longitude}`
    stopResolvedCoords.value = { latitude: stop.latitude, longitude: stop.longitude }
  } else {
    stopGpsInput.value = ''
    stopResolvedCoords.value = null
  }
  stopGpsError.value = null
  showStopForm.value = true
}

const stopMapsSearchUrl = computed<string | null>(() => {
  const query = [stopTitulo.value.trim(), stopLocalBusca.value.trim()].filter(Boolean).join(' ')
  if (!query) {
    return null
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
})

async function handlePasteStopGps() {
  stopGpsError.value = null
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
    stopGpsError.value = 'Seu navegador bloqueou leitura automática. Segure o dedo no campo e toque em Colar.'
    return
  }
  try {
    const text = (await navigator.clipboard.readText()).trim()
    if (!text) {
      stopGpsError.value = 'Nenhum link ou coordenada encontrada na área de transferência.'
      return
    }
    stopGpsInput.value = text
    onStopGpsInputChange()
    if (isShortGoogleMapsUrl(text) && !stopResolvedCoords.value) {
      await resolveStopGpsInput()
    }
  } catch {
    stopGpsError.value = 'Permissão de colar negada. Segure o dedo no campo e toque em Colar.'
  }
}

function clearStopGps() {
  stopGpsInput.value = ''
  stopResolvedCoords.value = null
  stopGpsError.value = null
}

function onStopGpsInputChange() {
  stopGpsError.value = null
  const raw = stopGpsInput.value.trim()
  if (!raw) {
    stopResolvedCoords.value = null
    return
  }
  const parsed = parseGoogleMapsPointInput(raw)
  stopResolvedCoords.value = parsed
}

async function resolveStopGpsInput(): Promise<{
  ok: boolean
  coords: { latitude: number; longitude: number } | null
}> {
  const raw = stopGpsInput.value.trim()
  stopGpsError.value = null
  if (!raw) {
    stopResolvedCoords.value = null
    return { ok: true, coords: null }
  }

  const localParsed = parseGoogleMapsPointInput(raw)
  if (localParsed) {
    stopResolvedCoords.value = localParsed
    return { ok: true, coords: localParsed }
  }

  if (isShortGoogleMapsUrl(raw)) {
    if (!isOnline.value) {
      stopGpsError.value =
        'Link curto precisa de internet para expandir. Cole as coordenadas (lat, lng) ou conecte-se.'
      return { ok: false, coords: null }
    }
    resolvingStopGps.value = true
    try {
      const res = await $fetch<{
        resolvedUrl: string
        latitude: number | null
        longitude: number | null
      }>('/api/resolve-maps-link', {
        method: 'POST',
        body: { url: raw },
      })
      if (res.latitude !== null && res.longitude !== null) {
        const coords = { latitude: res.latitude, longitude: res.longitude }
        stopResolvedCoords.value = coords
        stopGpsInput.value = `${res.latitude}, ${res.longitude}`
        return { ok: true, coords }
      }
      stopGpsError.value =
        'O link foi aberto, mas não continha coordenadas exatas. Cole o pino do estabelecimento ou digite "lat, lng".'
      return { ok: false, coords: null }
    } catch (err: unknown) {
      const fetchErr = err as { data?: { message?: string }; message?: string }
      stopGpsError.value =
        fetchErr?.data?.message ||
        fetchErr?.message ||
        'Não foi possível resolver este link curto do Google Maps.'
      return { ok: false, coords: null }
    } finally {
      resolvingStopGps.value = false
    }
  }

  stopGpsError.value =
    'Não foi possível extrair latitude/longitude deste link. Copie o link do pino no Google Maps ou digite "lat, lng".'
  return { ok: false, coords: null }
}

async function handleSaveStop() {
  if (!selectedTrip.value || !stopTitulo.value.trim()) {
    return
  }
  savingStop.value = true
  actionError.value = null
  try {
    const gpsResult = await resolveStopGpsInput()
    if (!gpsResult.ok) {
      return
    }
    const kmParsed = parsePtBrNumber(stopKmStr.value)
    const kmVal = kmParsed !== null && kmParsed >= 0 ? Math.round(kmParsed) : null
    const latVal = gpsResult.coords?.latitude ?? null
    const lngVal = gpsResult.coords?.longitude ?? null

    if (editingStopId.value) {
      const target = selectedTripStops.value.find((s) => s.id === editingStopId.value)
      if (target) {
        await updateStop(target, {
          titulo: stopTitulo.value,
          tipo: stopTipo.value,
          diaNumero: stopDiaNumero.value,
          dataPrevista: stopDataPrevista.value.trim() || null,
          horarioPrevisto: stopHorarioPrevisto.value.trim() || null,
          kmPrevisto: kmVal,
          localBusca: stopLocalBusca.value,
          observacoes: stopObs.value,
          latitude: latVal,
          longitude: lngVal,
        })
      }
    } else {
      await addStop({
        trip: selectedTrip.value,
        titulo: stopTitulo.value,
        tipo: stopTipo.value,
        diaNumero: stopDiaNumero.value,
        dataPrevista: stopDataPrevista.value.trim() || null,
        horarioPrevisto: stopHorarioPrevisto.value.trim() || null,
        kmPrevisto: kmVal,
        localBusca: stopLocalBusca.value,
        observacoes: stopObs.value,
        latitude: latVal,
        longitude: lngVal,
      })
    }

    showStopForm.value = false
    editingStopId.value = null
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao salvar parada.'
  } finally {
    savingStop.value = false
  }
}

async function handleCheckinFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }
  try {
    const remainingSlots = Math.max(0, 6 - checkinPhotos.value.length)
    for (const file of files.slice(0, remainingSlots)) {
      const processed = await processImageFile(file)
      checkinPhotos.value.push(processed)
    }
    if (files.length > remainingSlots) {
      feedbackMsg.value = 'Máximo de 6 fotos por vez no check-in (adicione mais pelo botão + Foto / Relato).'
    }
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao processar foto do check-in.'
  }
}

function openStopSupplementForm(stop: TripStopRecord) {
  clearCheckinPhoto()
  checkinEditMode.value = 'supplement'
  checkinModalStopId.value = stop.id
  checkinOdoStr.value = stop.checkin_odo_km !== null ? String(stop.checkin_odo_km) : ''
  checkinLegenda.value = ''
  checkinRelato.value = stop.relato ?? ''
}

async function handleSaveStopSupplement(stop: TripStopRecord) {
  if (!selectedTrip.value) {
    return
  }
  checkingInId.value = stop.id
  actionError.value = null
  try {
    const relatoRes = await saveStopRelato(stop, checkinRelato.value)
    let uploaded = 0
    let queued = 0
    if (checkinPhotos.value.length > 0) {
      const res = await addTripPhotos({
        trip: selectedTrip.value,
        paradaId: stop.id,
        photos: checkinPhotos.value.map((ph) => ({
          blob: ph.blob,
          legenda: checkinLegenda.value.trim() || `Parada: ${stop.titulo}`,
          capturadaEm: ph.capturedAt,
          gps: ph.gps,
        })),
      })
      uploaded = res.uploaded
      queued = res.queued
    }
    if (queued > 0 || relatoRes.queuedOffline) {
      feedbackMsg.value = 'Relato/fotos salvos offline — serão enviados ao reconectar!'
    } else if (uploaded > 0) {
      feedbackMsg.value = `Relato atualizado e ${uploaded} foto(s) adicionada(s) à parada!`
    } else {
      feedbackMsg.value = 'Relato da parada atualizado!'
    }
    checkinModalStopId.value = null
    checkinLegenda.value = ''
    checkinRelato.value = ''
    clearCheckinPhoto()
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao salvar foto ou relato.'
  } finally {
    checkingInId.value = null
  }
}

async function handleToggleCheckin(stopId: string, confirmCheckin = false) {
  const stop = selectedTripStops.value.find((s) => s.id === stopId)
  if (!stop) {
    return
  }
  if (!stop.checkin_em && !confirmCheckin) {
    clearCheckinPhoto()
    checkinEditMode.value = 'checkin'
    checkinModalStopId.value = stop.id
    const lastOdo = summary.value.ultimoOdoKm
    checkinOdoStr.value = lastOdo !== null ? String(lastOdo) : ''
    checkinLegenda.value = ''
    checkinRelato.value = stop.relato ?? ''
    return
  }

  checkingInId.value = stop.id
  actionError.value = null
  try {
    const parsedOdo = confirmCheckin ? parsePtBrNumber(checkinOdoStr.value) : null
    const odoVal = parsedOdo !== null && parsedOdo >= 0 ? Math.round(parsedOdo) : null
    const primaryPhoto = checkinPhotos.value[0] ?? null
    const baseLegenda = checkinLegenda.value.trim() || `Check-in: ${stop.titulo}`
    const extraPhotos = checkinPhotos.value.slice(1).map((ph) => ({
      blob: ph.blob,
      legenda: baseLegenda,
      capturadaEm: ph.capturedAt,
      gps: ph.gps,
    }))
    const res = await toggleStopCheckin(stop, {
      odoKm: odoVal,
      photoBlob: primaryPhoto?.blob ?? null,
      legenda: baseLegenda,
      relato: confirmCheckin ? checkinRelato.value : undefined,
      capturadaEm: primaryPhoto?.capturedAt ?? null,
      exifGps: primaryPhoto?.gps ?? null,
      extraPhotos,
    })

    if (res.queuedOffline) {
      feedbackMsg.value = 'Check-in, foto(s) e relato salvos offline — serão enviados ao reconectar.'
    } else if (checkinPhotos.value.length > 0) {
      feedbackMsg.value = `Check-in registrado com ${checkinPhotos.value.length} foto(s)!`
    } else if (confirmCheckin && checkinRelato.value.trim()) {
      feedbackMsg.value = 'Check-in e relato registrados na parada!'
    }

    checkinModalStopId.value = null
    checkinOdoStr.value = ''
    checkinLegenda.value = ''
    checkinRelato.value = ''
    clearCheckinPhoto()
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao registrar check-in.'
  } finally {
    checkingInId.value = null
  }
}

async function handleSyncTripQueueNow() {
  const res = await syncPendingTripActions()
  if (selectedTrip.value) {
    await fetchTripDetails(selectedTrip.value.id)
  }
  if (res.synced > 0) {
    feedbackMsg.value = `${res.synced} ação(ões) offline de viagem sincronizada(s).`
  }
}

async function handleRefreshOfflineData() {
  if (!selectedTrip.value || !isOnline.value || refreshingOffline.value) {
    return
  }
  refreshingOffline.value = true
  actionError.value = null
  try {
    await fetchTripDetails(selectedTrip.value.id)
    feedbackMsg.value = 'Viagem e coordenadas GPS atualizadas para uso em Modo Avião!'
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Erro ao atualizar dados offline.'
  } finally {
    refreshingOffline.value = false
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

async function handleFuelSavedFromTrip(result?: { status: 'synced' | 'pending' }) {
  editingEntry.value = null
  const isPending = result?.status === 'pending'
  feedbackMsg.value = isPending
    ? 'Abastecimento salvo na fila offline e vinculado à viagem!'
    : 'Abastecimento salvo e vinculado à viagem.'
  if (activeVehicle.value) {
    if (isPending) {
      void fetchEntries(activeVehicle.value.id)
    } else {
      await fetchEntries(activeVehicle.value.id)
    }
  }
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
      <input
        ref="checkinCameraInputRef"
        type="file"
        accept="image/*"
        capture="environment"
        class="hidden"
        @change="handleCheckinFileSelect"
      />
      <input
        ref="checkinGalleryInputRef"
        type="file"
        accept="image/*"
        multiple
        class="hidden"
        @change="handleCheckinFileSelect"
      />

      <!-- Banner de pendências offline da viagem -->
      <div
        v-if="pendingTripCount > 0"
        class="rounded-2xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-200"
      >
        <span class="flex items-center gap-2">
          <WifiOff class="w-4 h-4 text-amber-300 shrink-0" />
          {{ pendingTripCount }} check-in/foto na fila offline de viagem
        </span>
        <button
          v-if="isOnline"
          type="button"
          :disabled="syncingTripQueue"
          class="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-[11px] shrink-0"
          @click="handleSyncTripQueueNow"
        >
          {{ syncingTripQueue ? 'Enviando...' : 'Sincronizar' }}
        </button>
      </div>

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

          <div class="flex items-center gap-1.5">
            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              @click="openEditTripForm"
            >
              <Pencil class="w-3.5 h-3.5 text-cyan-400" />
              Editar
            </button>
            <button
              type="button"
              class="min-h-11 px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/55 hover:bg-cyan-500/25 text-cyan-200 text-xs font-extrabold inline-flex items-center gap-1.5"
              @click="showStoryModal = true"
            >
              <BookOpen class="w-3.5 h-3.5" />
              História
            </button>
            <button
              type="button"
              class="min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5"
              @click="showShareModal = true"
            >
              <Share2 class="w-3.5 h-3.5" />
              Resumo
            </button>
            <span
              class="px-2.5 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider"
              :class="getStatusBadgeClass(selectedTrip.status)"
            >
              {{ getTripStatusLabel(selectedTrip.status) }}
            </span>
          </div>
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

            <!-- Bloco de datas planejadas e realizadas -->
            <div class="flex flex-wrap items-center gap-1.5 pt-0.5 tabular-nums">
              <span
                v-if="selectedTripDateSummary?.rangeLabel"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-bold text-slate-100"
              >
                <Calendar class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>
                  {{ selectedTripDateSummary.isRealized ? 'Realizada:' : 'Previsão:' }}
                  {{ selectedTripDateSummary.rangeLabel }}
                </span>
              </span>

              <span
                v-if="selectedTripDateSummary?.countdownLabel"
                class="inline-flex items-center px-2 py-1 rounded-lg border text-[11px] font-extrabold"
                :class="getCountdownBadgeClass(selectedTripDateSummary.countdownTone)"
              >
                {{ selectedTripDateSummary.countdownLabel }}
              </span>

              <button
                v-if="!selectedTripDateSummary?.rangeLabel && isOnline"
                type="button"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-dashed border-slate-700 hover:border-cyan-400/60 text-[11px] font-bold text-cyan-300 transition"
                @click="openEditTripForm"
              >
                <Calendar class="w-3 h-3" />
                Definir datas
              </button>

              <span
                v-if="selectedTrip.status !== 'planejada' && selectedTrip.data_inicio && selectedTrip.data_prevista_inicio"
                class="text-[11px] text-slate-400"
              >
                Início real: {{ formatDateTime(selectedTrip.data_inicio) }}
                <template v-if="selectedTrip.data_fim">
                  · Fim real: {{ formatDateTime(selectedTrip.data_fim) }}
                </template>
              </span>
            </div>

            <p v-if="selectedTrip.observacoes" class="text-xs text-slate-400 leading-relaxed">
              {{ selectedTrip.observacoes }}
            </p>

            <!-- Status Offline + Interdições & Chuva -->
            <div class="flex flex-wrap items-center gap-1.5 pt-1">
              <span
                v-if="isSelectedTripOfflineReady"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-bold text-emerald-200 tabular-nums"
              >
                <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
                Salva p/ Modo Avião · {{ selectedTripGpsCount.withGps }}/{{ selectedTripGpsCount.total }} GPS
              </span>

              <button
                v-if="isOnline && (!isSelectedTripOfflineReady || selectedTripGpsCount.withGps < selectedTripGpsCount.total)"
                type="button"
                :disabled="refreshingOffline"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-[11px] font-bold text-cyan-300 transition disabled:opacity-50"
                @click="handleRefreshOfflineData"
              >
                <RefreshCw class="w-3 h-3 shrink-0" :class="refreshingOffline ? 'animate-spin' : ''" />
                {{ refreshingOffline ? 'Atualizando...' : 'Atualizar Offline' }}
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition"
                :class="
                  latestRouteAlertStatus === 'interditado'
                    ? 'bg-red-500/20 border-red-400/60 text-red-200 hover:bg-red-500/30'
                    : latestRouteAlertStatus === 'atencao'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                      : 'bg-slate-950 border-amber-400/40 text-amber-200 hover:border-amber-300'
                "
                @click="showRouteConditionsModal = true"
              >
                <ShieldAlert class="w-3.5 h-3.5 shrink-0" />
                Interdições & Chuva
                <span
                  v-if="latestRouteAlertStatus === 'interditado'"
                  class="px-1.5 py-0.5 rounded bg-red-500 text-slate-950 text-[9px] uppercase font-black"
                >
                  Alerta
                </span>
                <span
                  v-else-if="latestRouteAlertStatus === 'atencao'"
                  class="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] uppercase font-black"
                >
                  Atenção
                </span>
              </button>
            </div>
          </div>

          <div v-if="primaryMapsRoute || nextStopNav" class="space-y-2">
            <a
              v-if="primaryMapsRoute"
              :href="primaryMapsRoute.url"
              target="_blank"
              rel="noopener noreferrer"
              class="w-full min-h-11 px-3.5 rounded-xl bg-slate-950 border border-cyan-500/40 hover:border-cyan-400 text-cyan-300 text-xs font-bold flex items-center justify-center gap-2 transition"
            >
              <RouteIcon class="w-4 h-4 shrink-0" />
              <span class="truncate">{{ primaryMapsRoute.label }}</span>
              <ExternalLink class="w-3.5 h-3.5 shrink-0" />
            </a>

            <div
              v-if="nextStopNav"
              :class="
                nextStopOfflineLinks?.hasCoordinates
                  ? 'grid grid-cols-1 sm:grid-cols-3 gap-2'
                  : 'grid grid-cols-1 sm:grid-cols-2 gap-2'
              "
            >
              <a
                v-if="nextStopOfflineLinks?.hasCoordinates"
                :href="nextStopOfflineLinks.nativeGoogleMapsUrl"
                :target="isExternalHttpUrl(nextStopOfflineLinks.nativeGoogleMapsUrl) ? '_blank' : undefined"
                :rel="isExternalHttpUrl(nextStopOfflineLinks.nativeGoogleMapsUrl) ? 'noopener noreferrer' : undefined"
                class="min-h-11 px-3.5 rounded-xl bg-slate-950 border border-emerald-500/45 hover:border-emerald-400 text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Navigation class="w-4 h-4 shrink-0" />
                <span class="truncate">
                  GPS Offline (Maps) · {{ nextUncheckedStop?.titulo || nextStopNav.targetLabel }}
                </span>
              </a>

              <a
                :href="nextStopOfflineLinks ? nextStopOfflineLinks.webGoogleMapsUrl : nextStopNav.googleMapsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <MapPin class="w-4 h-4 shrink-0" />
                <span class="truncate">
                  {{
                    nextStopNav.isIntermediateStop
                      ? `Ir no Maps · Próx.: ${nextStopNav.targetLabel}`
                      : `Ir no Maps · ${nextStopNav.targetLabel}`
                  }}
                </span>
                <ExternalLink class="w-3.5 h-3.5 shrink-0" />
              </a>

              <a
                :href="nextStopOfflineLinks ? nextStopOfflineLinks.wazeUrl : nextStopNav.wazeUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="min-h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-sky-400/60 text-sky-300 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Compass class="w-4 h-4 shrink-0" />
                <span class="truncate">
                  {{
                    nextStopNav.isIntermediateStop
                      ? `Ir no Waze · Próx.: ${nextStopNav.targetLabel}`
                      : `Ir no Waze · ${nextStopNav.targetLabel}`
                  }}
                </span>
                <ExternalLink class="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            <p v-if="!isOnline" class="text-[11px] text-amber-200 flex items-start gap-1.5">
              <WifiOff class="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
              <span>Modo Avião: o Google Maps offline navega ponto a ponto via satélite (toque em GPS Offline na próxima parada).</span>
            </p>
            <p v-else class="text-[11px] text-slate-400">
              Dica: abra a rota completa do dia com sinal ou use o botão GPS Offline (Maps) nas paradas com coordenadas salvas.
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
              :disabled="Boolean(activeTrip && activeTrip.id !== selectedTrip.id)"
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
                class="min-h-12 px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/50 hover:bg-emerald-500/25 text-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition"
                @click="openLifecyclePrompt('finish')"
              >
                <Flag class="w-4 h-4" />
                Concluir
              </button>
            </template>

            <button
              v-if="!confirmDeleteTrip"
              type="button"
              class="min-h-12 px-3.5 rounded-xl bg-red-500/10 border border-red-500/35 hover:bg-red-500/20 text-red-300 font-bold text-xs flex items-center justify-center gap-1.5 transition"
              aria-label="Excluir viagem"
              @click="confirmDeleteTrip = true"
            >
              <Trash2 class="w-4 h-4" />
              Excluir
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
              Excluir viagem, paradas, fotos, gastos e checklist? Os abastecimentos vinculados continuam no histórico.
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
        <section class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3 tabular-nums">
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
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Total viagem</span>
            <p class="mt-0.5 text-lg font-extrabold text-cyan-300">
              {{ currencyFormatter.format(selectedTripMetrics.totalGastoGeral) }}
            </p>
            <span class="text-[11px] text-slate-500">
              Comb. {{ currencyFormatter.format(selectedTripMetrics.totalGasto) }} + Extras {{ currencyFormatter.format(selectedTripMetrics.totalGastosExtras) }}
            </span>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Consumo</span>
            <p class="mt-0.5 text-lg font-extrabold text-emerald-300">
              {{ selectedTripMetrics.mediaKmPorL !== null ? `${formatDecimal(selectedTripMetrics.mediaKmPorL, 2)} km/L` : '—' }}
            </p>
            <span class="text-[11px] text-slate-500">
              {{ selectedTripMetrics.custoPorKm !== null ? `Comb. R$ ${formatDecimal(selectedTripMetrics.custoPorKm, 2)}/km` : `${formatDecimal(selectedTripMetrics.totalLitros, 1)} L` }}
            </span>
          </div>

          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Diário</span>
            <p class="mt-0.5 text-lg font-extrabold text-amber-300">
              {{ selectedTripMetrics.paradasConcluidas }}/{{ selectedTripMetrics.totalParadas }}
            </p>
            <span class="text-[11px] text-slate-500">
              paradas · {{ selectedTripPhotos.length }} foto(s) · {{ selectedTripMetrics.checklistConcluidos }}/{{ selectedTripMetrics.totalChecklist }} check
            </span>
          </div>
        </section>

        <!-- 4 Abas internas: Roadbook | Álbum | Gastos | Checklist -->
        <div class="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-900 border border-slate-800 lg:max-w-xl">
          <button
            type="button"
            class="min-h-11 rounded-xl text-[11px] sm:text-xs font-bold transition"
            :class="activeTab === 'roadbook' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'roadbook'"
          >
            Roadbook
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl text-[11px] sm:text-xs font-bold transition"
            :class="activeTab === 'album' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'album'"
          >
            Álbum ({{ selectedTripPhotos.length }})
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl text-[11px] sm:text-xs font-bold transition"
            :class="activeTab === 'gastos' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'gastos'"
          >
            Gastos
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl text-[11px] sm:text-xs font-bold transition"
            :class="activeTab === 'checklist' ? 'bg-cyan-400 text-slate-950 font-extrabold' : 'text-slate-300'"
            @click="activeTab = 'checklist'"
          >
            Check ({{ selectedTripMetrics.checklistConcluidos }}/{{ selectedTripMetrics.totalChecklist }})
          </button>
        </div>

        <div v-if="loadingDetails" class="py-6 flex justify-center">
          <LoaderCircle class="w-6 h-6 text-cyan-400 animate-spin" />
        </div>

        <!-- ABA 1: ROADBOOK DE PARADAS MULTI-DIA -->
        <section v-else-if="activeTab === 'roadbook'" class="space-y-3.5">
          <!-- Alerta de autonomia -->
          <div
            v-if="autonomyAlerts.length > 0"
            class="rounded-2xl bg-amber-500/15 border border-amber-500/40 p-3.5 space-y-1 text-xs text-amber-200"
          >
            <p class="font-extrabold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle class="w-4 h-4 shrink-0" />
              Alerta de autonomia no roadbook (segura ~{{ autonomyAlerts[0]!.safeAutonomyKm }} km)
            </p>
            <p v-for="al in autonomyAlerts" :key="al.stopId" class="leading-relaxed">
              • Até <strong>{{ al.stopTitle }}</strong> (km {{ al.kmPrevisto }}): trecho de
              <strong class="tabular-nums">{{ al.gapKm }} km</strong> sem parada de abastecimento marcada.
            </p>
          </div>

          <button
            v-if="!showStopForm"
            type="button"
            :disabled="!isOnline"
            class="w-full min-h-12 px-4 rounded-xl bg-slate-900 border border-dashed border-slate-700 hover:border-cyan-400 text-cyan-300 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-45"
            @click="openAddStopForm"
          >
            <Plus class="w-4 h-4" />
            Adicionar parada ao roadbook
          </button>

          <form
            v-else
            class="rounded-2xl bg-slate-900 border border-cyan-500/40 p-4 space-y-3"
            @submit.prevent="handleSaveStop"
          >
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                {{ editingStopId ? 'Editar Parada' : 'Nova Parada' }}
              </h3>
              <button type="button" class="text-slate-400 p-1" @click="showStopForm = false">
                <X class="w-4 h-4" />
              </button>
            </div>

            <input
              v-model="stopTitulo"
              type="text"
              required
              placeholder="Ex.: Maringá / Rota da Serpente / Rota Biker 1"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />

            <div class="grid grid-cols-3 gap-2">
              <select
                v-model="stopTipo"
                class="col-span-2 min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
              >
                <option v-for="opt in TRIP_STOP_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>

              <select
                v-model.number="stopDiaNumero"
                class="min-h-11 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
              >
                <option v-for="d in 15" :key="d" :value="d">Dia {{ d }}</option>
              </select>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <input
                v-model="stopHorarioPrevisto"
                type="text"
                maxlength="40"
                placeholder="Horário prev. (ex.: 06:00)"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <input
                v-model="stopDataPrevista"
                type="date"
                aria-label="Data específica da parada"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <input
                v-model="stopKmStr"
                type="text"
                inputmode="numeric"
                placeholder="Km acumulado (opc.)"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
              />
              <input
                v-model="stopLocalBusca"
                type="text"
                placeholder="Cidade/local p/ GPS (opc.)"
                class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <!-- Pino exato do Google Maps ou Coordenada GPS -->
            <div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label for="stop-gps-input" class="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                  <MapPin class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Link do Google Maps ou Coordenada GPS (opc.)
                </label>
                <div class="flex items-center gap-2">
                  <a
                    v-if="stopMapsSearchUrl"
                    :href="stopMapsSearchUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-200"
                  >
                    <Search class="w-3 h-3" />
                    Buscar no Maps
                    <ExternalLink class="w-3 h-3" />
                  </a>
                  <button
                    v-if="stopGpsInput.trim() || stopResolvedCoords"
                    type="button"
                    class="text-[11px] font-bold text-slate-400 hover:text-red-300"
                    @click="clearStopGps"
                  >
                    Limpar GPS
                  </button>
                </div>
              </div>

              <div class="flex gap-1.5">
                <input
                  id="stop-gps-input"
                  v-model="stopGpsInput"
                  type="text"
                  placeholder="https://maps.app.goo.gl/... ou -21.7801, -52.1524"
                  class="flex-1 min-w-0 min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  @input="onStopGpsInputChange"
                  @blur="isShortGoogleMapsUrl(stopGpsInput) && !stopResolvedCoords ? resolveStopGpsInput() : null"
                />
                <button
                  type="button"
                  class="min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                  title="Colar link ou coordenada da área de transferência"
                  @click="handlePasteStopGps"
                >
                  <ClipboardPaste class="w-3.5 h-3.5 text-cyan-400" />
                  Colar
                </button>
                <button
                  v-if="isShortGoogleMapsUrl(stopGpsInput) && !stopResolvedCoords"
                  type="button"
                  :disabled="resolvingStopGps || !isOnline"
                  class="min-h-10 px-3 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-[11px] font-bold shrink-0 disabled:opacity-50"
                  @click="resolveStopGpsInput"
                >
                  {{ resolvingStopGps ? 'Lendo...' : 'Extrair' }}
                </button>
              </div>

              <div v-if="stopResolvedCoords" class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-bold tabular-nums">
                  <MapPin class="w-3 h-3" />
                  GPS: {{ stopResolvedCoords.latitude }}, {{ stopResolvedCoords.longitude }}
                </span>
                <a
                  :href="`https://www.google.com/maps/search/?api=1&query=${stopResolvedCoords.latitude},${stopResolvedCoords.longitude}`"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 font-bold text-cyan-300 hover:text-cyan-200"
                >
                  Testar pino no Maps
                  <ExternalLink class="w-3 h-3" />
                </a>
              </div>

              <p v-if="stopGpsError" class="text-[11px] text-amber-300 leading-snug">
                {{ stopGpsError }}
              </p>
              <p v-else-if="!stopResolvedCoords" class="text-[10px] text-slate-500 leading-snug">
                No Google Maps, abra o posto exato → Compartilhar → Copiar link e cole aqui para cair na porta exata offline.
              </p>
            </div>

            <input
              v-model="stopObs"
              type="text"
              placeholder="Observação rápida (opcional)"
              class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />

            <button
              type="submit"
              :disabled="savingStop || !stopTitulo.trim()"
              class="w-full min-h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs uppercase tracking-wider"
            >
              {{ savingStop ? 'Salvando...' : editingStopId ? 'Salvar alterações' : 'Salvar parada' }}
            </button>
          </form>

          <div
            v-if="groupedStopsByDay.length === 0"
            class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center text-xs text-slate-400"
          >
            Nenhuma parada cadastrada neste roadbook ainda.
          </div>

          <div v-else class="space-y-4">
            <div v-for="group in groupedStopsByDay" :key="group.dayNumber" class="space-y-2.5">
              <div class="flex items-center justify-between gap-2 px-1">
                <span class="text-xs font-extrabold uppercase tracking-wider text-cyan-300 tabular-nums">
                  Dia {{ group.dayNumber }}
                  <span
                    v-if="resolveTripDayDateIso(selectedTrip, group.dayNumber, group.stops)"
                    class="text-slate-200 font-bold normal-case"
                  >
                    · {{ formatTripIsoDateBr(resolveTripDayDateIso(selectedTrip, group.dayNumber, group.stops), { includeWeekday: true }) }}
                  </span>
                </span>
                <div class="flex items-center gap-2">
                  <span class="text-[11px] text-slate-500">
                    {{ group.stops.length }} parada(s)
                  </span>
                  <a
                    v-if="buildGoogleMapsDayRouteUrl(group.stops)"
                    :href="buildGoogleMapsDayRouteUrl(group.stops)!"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-[11px] font-bold text-cyan-300 inline-flex items-center gap-1 transition"
                  >
                    Rota Dia {{ group.dayNumber }} (Maps)
                    <ExternalLink class="w-3 h-3" />
                  </a>
                </div>
              </div>

              <ul class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
                <li
                  v-for="(stop, idx) in group.stops"
                  :key="stop.id"
                  class="rounded-2xl bg-slate-900 border p-3.5 space-y-2.5"
                  :class="
                    stop.checkin_em || hasPendingCheckin(stop.id)
                      ? 'border-emerald-500/45'
                      : 'border-slate-800'
                  "
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2.5 min-w-0">
                      <span
                        class="w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5"
                        :class="
                          stop.checkin_em || hasPendingCheckin(stop.id)
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-950 border border-slate-700 text-slate-300'
                        "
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
                            · Km {{ stop.km_previsto.toLocaleString('pt-BR') }}
                          </span>
                        </p>
                        <p
                          v-if="stop.local_busca"
                          class="text-[11px] text-slate-300 flex items-start gap-1 mt-0.5 leading-snug"
                        >
                          <MapPin class="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                          <span>{{ stop.local_busca }}</span>
                        </p>
                        <div
                          v-if="stop.horario_previsto || stop.data_prevista || resolveStopDateIso(selectedTrip, stop) || (stop.latitude != null && stop.longitude != null)"
                          class="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-bold tabular-nums"
                        >
                          <span
                            v-if="resolveStopDateIso(selectedTrip, stop)"
                            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300"
                          >
                            <Calendar class="w-2.5 h-2.5 text-cyan-400" />
                            {{ formatTripIsoDateBr(resolveStopDateIso(selectedTrip, stop), { omitYear: true }) }}
                          </span>
                          <span
                            v-if="stop.horario_previsto"
                            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 border border-cyan-500/35 text-cyan-300"
                          >
                            <Clock class="w-2.5 h-2.5" />
                            {{ stop.horario_previsto }}
                          </span>
                          <span
                            v-if="stop.latitude != null && stop.longitude != null"
                            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200"
                            :title="`GPS: ${stop.latitude}, ${stop.longitude}`"
                          >
                            <MapPin class="w-2.5 h-2.5" />
                            GPS ✓
                          </span>
                        </div>
                      </div>
                    </div>

                    <div class="flex items-center gap-0.5 shrink-0">
                      <button
                        v-if="idx > 0"
                        type="button"
                        class="text-slate-400 hover:text-cyan-300 p-1.5"
                        aria-label="Mover parada para cima"
                        @click="reorderStopInDay(selectedTrip.id, stop.id, 'up')"
                      >
                        <ArrowUp class="w-3.5 h-3.5" />
                      </button>
                      <button
                        v-if="idx < group.stops.length - 1"
                        type="button"
                        class="text-slate-400 hover:text-cyan-300 p-1.5"
                        aria-label="Mover parada para baixo"
                        @click="reorderStopInDay(selectedTrip.id, stop.id, 'down')"
                      >
                        <ArrowDown class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        class="text-slate-400 hover:text-cyan-300 p-1.5"
                        aria-label="Editar parada"
                        @click="openEditStopForm(stop)"
                      >
                        <Pencil class="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        class="text-slate-500 hover:text-red-400 p-1.5"
                        aria-label="Remover parada"
                        @click="deleteStop(stop)"
                      >
                        <Trash2 class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p v-if="stop.observacoes" class="text-xs text-slate-400">
                    {{ stop.observacoes }}
                  </p>

                  <!-- Relato do viajante nesta parada -->
                  <blockquote
                    v-if="stop.relato?.trim()"
                    class="border-l-2 border-cyan-400/70 bg-slate-950/70 rounded-r-xl px-3 py-2 text-xs text-slate-100 leading-relaxed whitespace-pre-line"
                  >
                    {{ stop.relato }}
                  </blockquote>

                  <!-- Miniaturas de fotos da parada (sincronizadas + offline) -->
                  <div
                    v-if="photosForStop(stop.id).length > 0 || pendingPhotosForStop(stop.id).length > 0"
                    class="flex gap-1.5 overflow-x-auto pb-0.5"
                  >
                    <button
                      v-for="pph in pendingPhotosForStop(stop.id)"
                      :key="`pend-${pph.id}`"
                      type="button"
                      class="relative w-14 h-14 rounded-lg overflow-hidden border border-amber-400/60 shrink-0 bg-slate-950"
                      @click="activeTab = 'album'"
                    >
                      <img
                        :src="pendingStopBlobUrls[pph.id]"
                        :alt="pph.legenda || stop.titulo"
                        class="w-full h-full object-cover"
                      />
                      <span class="absolute bottom-0 inset-x-0 bg-amber-400/90 text-slate-950 text-[8px] font-black text-center leading-tight">
                        OFFLINE
                      </span>
                    </button>
                    <button
                      v-for="ph in photosForStop(stop.id)"
                      :key="ph.id"
                      type="button"
                      class="w-14 h-14 rounded-lg overflow-hidden border border-slate-700 shrink-0 bg-slate-950"
                      @click="activeTab = 'album'"
                    >
                      <img
                        v-if="signedPhotoUrls[ph.foto_url]"
                        :src="signedPhotoUrls[ph.foto_url]"
                        :alt="ph.legenda || stop.titulo"
                        class="w-full h-full object-cover"
                      />
                    </button>
                  </div>

                  <!-- Formulário rápido de check-in ou complemento (+ Foto / Relato) -->
                  <div
                    v-if="checkinModalStopId === stop.id"
                    class="rounded-xl bg-slate-950 border border-cyan-500/40 p-3 space-y-2.5"
                  >
                    <div class="flex items-center justify-between">
                      <span class="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                        {{ checkinEditMode === 'supplement' ? 'Fotos & Relato desta parada' : 'Check-in com Fotos & Relato' }}
                      </span>
                      <button
                        type="button"
                        class="text-slate-400 hover:text-slate-200 p-0.5"
                        @click="checkinModalStopId = null; clearCheckinPhoto()"
                      >
                        <X class="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <input
                        v-if="checkinEditMode === 'checkin'"
                        v-model="checkinOdoStr"
                        type="text"
                        inputmode="numeric"
                        placeholder="Odômetro (km, opc.)"
                        class="w-full min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 tabular-nums"
                      />
                      <input
                        v-model="checkinLegenda"
                        type="text"
                        :class="checkinEditMode === 'supplement' ? 'col-span-2' : ''"
                        placeholder="Legenda das fotos (opc.)"
                        class="w-full min-h-10 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50"
                      />
                    </div>

                    <textarea
                      v-model="checkinRelato"
                      rows="3"
                      placeholder="Relato / diário deste lugar (opc. — use o microfone do teclado para ditar rápido!)"
                      class="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 leading-relaxed focus:outline-none focus:border-cyan-400"
                    />

                    <div v-if="checkinPhotos.length > 0" class="flex flex-wrap gap-2">
                      <div
                        v-for="(ph, pIdx) in checkinPhotos"
                        :key="ph.previewUrl"
                        class="relative w-16 h-16 rounded-lg overflow-hidden border border-emerald-400/50 bg-slate-900"
                      >
                        <img
                          :src="ph.previewUrl"
                          alt="Prévia da foto"
                          class="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          class="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-950/85 text-red-300 flex items-center justify-center"
                          aria-label="Remover foto"
                          @click="removeCheckinPhotoAt(pIdx)"
                        >
                          <X class="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        class="min-h-10 rounded-lg bg-slate-900 border border-dashed border-slate-700 text-xs font-semibold text-cyan-300 flex items-center justify-center gap-1.5"
                        @click="checkinCameraInputRef?.click()"
                      >
                        <Camera class="w-3.5 h-3.5" />
                        {{ checkinPhotos.length > 0 ? '+ Câmera' : 'Foto câmera' }}
                      </button>
                      <button
                        type="button"
                        class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5"
                        @click="checkinGalleryInputRef?.click()"
                      >
                        <ImageIcon class="w-3.5 h-3.5 text-cyan-400" />
                        {{ checkinPhotos.length > 0 ? '+ Galeria' : 'Fotos galeria' }}
                      </button>
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300"
                        @click="checkinModalStopId = null; clearCheckinPhoto()"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        :disabled="checkingInId === stop.id"
                        class="min-h-10 rounded-lg bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1"
                        @click="checkinEditMode === 'supplement' ? handleSaveStopSupplement(stop) : handleToggleCheckin(stop.id, true)"
                      >
                        <LoaderCircle v-if="checkingInId === stop.id" class="w-3.5 h-3.5 animate-spin" />
                        <Navigation v-else class="w-3.5 h-3.5" />
                        {{ checkinEditMode === 'supplement' ? 'Salvar relato/fotos' : 'Confirmar check-in' }}
                      </button>
                    </div>
                  </div>

                  <!-- Rodapé da parada: links GPS + Check-in -->
                  <div v-else class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <a
                        v-if="getStopGpsLinks(stop).hasCoordinates"
                        :href="getStopGpsLinks(stop).nativeGoogleMapsUrl"
                        :target="isExternalHttpUrl(getStopGpsLinks(stop).nativeGoogleMapsUrl) ? '_blank' : undefined"
                        :rel="isExternalHttpUrl(getStopGpsLinks(stop).nativeGoogleMapsUrl) ? 'noopener noreferrer' : undefined"
                        class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-emerald-500/45 text-[11px] font-bold text-emerald-200 hover:border-emerald-400 inline-flex items-center gap-1"
                      >
                        <Navigation class="w-3 h-3" />
                        GPS Offline (Maps)
                      </a>
                      <a
                        :href="getStopGpsLinks(stop).webGoogleMapsUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-bold text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300 inline-flex items-center gap-1"
                      >
                        Maps
                        <ExternalLink class="w-3 h-3" />
                      </a>
                      <a
                        :href="getStopGpsLinks(stop).wazeUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="min-h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-bold text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300 inline-flex items-center gap-1"
                      >
                        Waze
                        <ExternalLink class="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        :title="`Copiar ${getStopGpsLinks(stop).hasCoordinates ? 'coordenada GPS' : 'endereço'} para colar na lupa do Maps/Waze: ${getStopCopyableGpsText(stop)}`"
                        class="min-h-9 px-2.5 rounded-lg bg-slate-950 border text-[11px] font-bold inline-flex items-center gap-1 transition"
                        :class="
                          copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'gps'
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                            : 'border-slate-800 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300'
                        "
                        @click="handleCopyStopAction(stop, 'gps')"
                      >
                        <Check
                          v-if="copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'gps'"
                          class="w-3 h-3"
                        />
                        <MapPin v-else class="w-3 h-3" />
                        {{
                          copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'gps'
                            ? getStopGpsLinks(stop).hasCoordinates
                              ? 'GPS copiado!'
                              : 'Copiado!'
                            : getStopGpsLinks(stop).hasCoordinates
                              ? 'Copiar GPS'
                              : 'Endereço'
                        }}
                      </button>
                      <button
                        type="button"
                        :title="`Copiar link de navegação: ${getStopGpsLinks(stop).webGoogleMapsUrl}`"
                        class="min-h-9 px-2.5 rounded-lg bg-slate-950 border text-[11px] font-bold inline-flex items-center gap-1 transition"
                        :class="
                          copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'link'
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                            : 'border-slate-800 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-300'
                        "
                        @click="handleCopyStopAction(stop, 'link')"
                      >
                        <Check
                          v-if="copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'link'"
                          class="w-3 h-3"
                        />
                        <Copy v-else class="w-3 h-3" />
                        {{
                          copiedStopAction?.stopId === stop.id && copiedStopAction.kind === 'link'
                            ? 'Link copiado!'
                            : 'Link'
                        }}
                      </button>
                    </div>

                    <div class="flex items-center gap-2">
                      <span
                        v-if="hasPendingCheckin(stop.id)"
                        class="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold"
                      >
                        Offline
                      </span>
                      <span
                        v-else-if="stop.checkin_em"
                        class="text-[11px] text-emerald-300 font-semibold tabular-nums"
                      >
                        ✓ {{ formatDateTime(stop.checkin_em) }}
                        <span v-if="stop.checkin_odo_km !== null">
                          · {{ stop.checkin_odo_km.toLocaleString('pt-BR') }} km
                        </span>
                      </span>

                      <button
                        v-if="stop.checkin_em"
                        type="button"
                        class="min-h-10 px-3 rounded-xl bg-cyan-500/15 border border-cyan-400/55 hover:bg-cyan-500/25 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                        @click="openStopSupplementForm(stop)"
                      >
                        <Camera class="w-3.5 h-3.5" />
                        + Foto / Relato
                      </button>

                      <button
                        type="button"
                        :disabled="checkingInId === stop.id || hasPendingCheckin(stop.id)"
                        class="min-h-10 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                        :class="
                          stop.checkin_em
                            ? 'bg-slate-950 border-slate-700 text-slate-300'
                            : 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/25'
                        "
                        @click="handleToggleCheckin(stop.id, Boolean(stop.checkin_em))"
                      >
                        <Camera v-if="!stop.checkin_em" class="w-3.5 h-3.5" />
                        {{ stop.checkin_em ? 'Desfazer' : 'Check-in' }}
                      </button>
                    </div>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <!-- ABA 2: ÁLBUM DE FOTOS -->
        <TripAlbumTab
          v-else-if="activeTab === 'album'"
          :trip="selectedTrip"
          :stops="selectedTripStops"
          :photos="selectedTripPhotos"
          :signed-urls="signedPhotoUrls"
          @notify="feedbackMsg = $event"
          @error="actionError = $event"
        />

        <!-- ABA 3: GASTOS & ABASTECIMENTOS -->
        <TripExpensesTab
          v-else-if="activeTab === 'gastos'"
          :trip="selectedTrip"
          :metrics="selectedTripMetrics"
          :entries="selectedTripEntries"
          :expenses="selectedTripExpenses"
          :is-online="isOnline"
          @open-new-fuel="openFuelForTrip"
          @open-edit-fuel="openEditFuelFromTrip"
          @notify="feedbackMsg = $event"
          @error="actionError = $event"
        />

        <!-- ABA 4: CHECKLIST DE PREPARAÇÃO -->
        <section v-else class="space-y-3">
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

          <ul v-if="selectedTripChecklist.length > 0" class="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-2.5">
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

        <TripShareCardModal
          v-model="showShareModal"
          :trip="selectedTrip"
          :vehicle-label="activeVehicle.apelido"
          :metrics="selectedTripMetrics"
          :stops="selectedTripStops"
          :photos="selectedTripPhotos"
          :signed-urls="signedPhotoUrls"
          @open-story="showStoryModal = true"
        />

        <TripStoryModal
          v-model="showStoryModal"
          :trip="selectedTrip"
          :vehicle-label="activeVehicle.apelido"
          :metrics="selectedTripMetrics"
          :stops="selectedTripStops"
          :photos="selectedTripPhotos"
          :signed-urls="signedPhotoUrls"
          :is-online="isOnline"
          @notify="feedbackMsg = $event"
          @error="actionError = $event"
        />

        <TripRouteConditionsModal
          v-model="showRouteConditionsModal"
          :trip="selectedTrip"
          :stops="selectedTripStops"
          :is-online="isOnline"
          :reports-by-scope="selectedTripRouteReports"
          @notify="feedbackMsg = $event"
        />
      </template>

      <!-- MODO LISTA DE VIAGENS -->
      <template v-else>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-extrabold text-slate-50">
              Diário de Viagem
            </h1>
            <p class="text-xs text-slate-400">
              Roteiros, paradas, fotos e gastos de {{ activeVehicle.apelido }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-12 px-3.5 rounded-xl bg-amber-400/15 border border-amber-400/50 hover:bg-amber-400/25 text-amber-200 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 transition disabled:opacity-45"
              @click="showAiPlannerModal = true"
            >
              <Sparkles class="w-4 h-4 text-amber-300" />
              Criar com IA
            </button>
            <button
              type="button"
              :disabled="!isOnline"
              class="min-h-12 px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 transition disabled:opacity-45"
              @click="openNewTripForm"
            >
              <Plus class="w-4 h-4" />
              Nova Viagem
            </button>
          </div>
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
              <p
                v-if="getTripCardDates(activeTrip).rangeLabel"
                class="text-[11px] font-semibold text-cyan-200 flex items-center gap-1.5 pt-0.5 tabular-nums"
              >
                <Calendar class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{{ getTripCardDates(activeTrip).rangeLabel }}</span>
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

          <div class="flex items-center gap-2">
            <button
              type="button"
              class="flex-1 min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
              @click="openTripDetail(activeTrip.id)"
            >
              Abrir Roadbook
              <ChevronRight class="w-4 h-4" />
            </button>
            <button
              type="button"
              class="min-h-12 px-3 rounded-xl bg-red-500/10 border border-red-500/35 hover:bg-red-500/20 text-red-300 text-xs font-bold inline-flex items-center gap-1.5 transition"
              aria-label="Excluir viagem em andamento"
              @click="listDeleteTripId = listDeleteTripId === activeTrip.id ? null : activeTrip.id"
            >
              <Trash2 class="w-4 h-4" />
              Excluir
            </button>
          </div>

          <div
            v-if="listDeleteTripId === activeTrip.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2"
          >
            <p class="text-xs text-red-200 font-semibold">
              Excluir "{{ activeTrip.titulo }}", paradas, fotos, gastos e checklist? Os abastecimentos continuam no histórico.
            </p>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                @click="listDeleteTripId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingListTripId === activeTrip.id"
                class="min-h-10 rounded-lg bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold"
                @click="handleDeleteTripFromList(activeTrip)"
              >
                {{ deletingListTripId === activeTrip.id ? 'Excluindo...' : 'Confirmar exclusão' }}
              </button>
            </div>
          </div>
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
              Planeje paradas por dia (ex.: CG → Maringá → Rota da Serpente → Curitiba), tire fotos nos check-ins e acompanhe todos os gastos.
            </p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              :disabled="!isOnline"
              class="w-full min-h-12 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
              @click="showAiPlannerModal = true"
            >
              <Sparkles class="w-4 h-4" />
              Criar rota com IA
            </button>
            <button
              type="button"
              :disabled="!isOnline"
              class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-45"
              @click="openNewTripForm"
            >
              <Plus class="w-4 h-4" />
              Criar manualmente
            </button>
          </div>
        </section>

        <!-- Planejadas -->
        <section v-if="plannedTrips.length > 0" class="space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-400">
            Planejadas ({{ plannedTrips.length }})
          </h2>
          <div class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
            <div
              v-for="trip in plannedTrips"
              :key="trip.id"
              class="rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-400/40 p-4 space-y-2.5 transition"
            >
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  class="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                  @click="openTripDetail(trip.id)"
                >
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase bg-amber-500/15 border-amber-400/40 text-amber-300">
                        Planejada
                      </span>
                      <span
                        v-if="getTripCardDates(trip).countdownLabel"
                        class="inline-block px-2 py-0.5 rounded-md border text-[10px] font-extrabold tabular-nums"
                        :class="getCountdownBadgeClass(getTripCardDates(trip).countdownTone)"
                      >
                        {{ getTripCardDates(trip).countdownLabel }}
                      </span>
                    </div>
                    <p class="text-sm font-extrabold text-slate-50 truncate">{{ trip.titulo }}</p>
                    <p class="text-xs text-slate-400 truncate">
                      {{ trip.origem || 'Origem' }} → {{ trip.destino || 'Destino' }}
                      <span v-if="trip.km_estimado"> · ~{{ trip.km_estimado.toLocaleString('pt-BR') }} km</span>
                    </p>
                    <p
                      v-if="getTripCardDates(trip).rangeLabel"
                      class="text-[11px] font-semibold text-cyan-300 flex items-center gap-1.5 tabular-nums"
                    >
                      <Calendar class="w-3 h-3 shrink-0" />
                      <span>{{ getTripCardDates(trip).rangeLabel }}</span>
                    </p>
                  </div>
                  <ChevronRight class="w-4 h-4 text-slate-500 shrink-0" />
                </button>

                <button
                  type="button"
                  class="min-h-10 min-w-10 px-2.5 rounded-xl bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 text-red-300 flex items-center justify-center shrink-0 transition"
                  :aria-label="`Excluir viagem ${trip.titulo}`"
                  @click="listDeleteTripId = listDeleteTripId === trip.id ? null : trip.id"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>

              <div
                v-if="listDeleteTripId === trip.id"
                class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2"
              >
                <p class="text-xs text-red-200 font-semibold">
                  Excluir "{{ trip.titulo }}", paradas, fotos, gastos e checklist?
                </p>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                    @click="listDeleteTripId = null"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    :disabled="deletingListTripId === trip.id"
                    class="min-h-10 rounded-lg bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold"
                    @click="handleDeleteTripFromList(trip)"
                  >
                    {{ deletingListTripId === trip.id ? 'Excluindo...' : 'Confirmar exclusão' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Concluídas -->
        <section v-if="completedTrips.length > 0" class="space-y-2.5">
          <h2 class="text-xs font-bold uppercase tracking-wider text-slate-400">
            Concluídas ({{ completedTrips.length }})
          </h2>
          <div class="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
            <div
              v-for="trip in completedTrips"
              :key="trip.id"
              class="rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-600 p-4 space-y-2.5 transition"
            >
              <div class="flex items-center justify-between gap-2">
                <button
                  type="button"
                  class="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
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
                    <p
                      v-if="getTripCardDates(trip).rangeLabel"
                      class="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5 tabular-nums"
                    >
                      <Calendar class="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>{{ getTripCardDates(trip).rangeLabel }}</span>
                    </p>
                  </div>
                  <ChevronRight class="w-4 h-4 text-slate-500 shrink-0" />
                </button>

                <button
                  type="button"
                  class="min-h-10 min-w-10 px-2.5 rounded-xl bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 text-red-300 flex items-center justify-center shrink-0 transition"
                  :aria-label="`Excluir viagem ${trip.titulo}`"
                  @click="listDeleteTripId = listDeleteTripId === trip.id ? null : trip.id"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>

              <div
                v-if="listDeleteTripId === trip.id"
                class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2"
              >
                <p class="text-xs text-red-200 font-semibold">
                  Excluir "{{ trip.titulo }}" e seus registros? Os abastecimentos vinculados permanecem no histórico.
                </p>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="min-h-10 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200"
                    @click="listDeleteTripId = null"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    :disabled="deletingListTripId === trip.id"
                    class="min-h-10 rounded-lg bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold"
                    @click="handleDeleteTripFromList(trip)"
                  >
                    {{ deletingListTripId === trip.id ? 'Excluindo...' : 'Confirmar exclusão' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>
    </template>

    <!-- Modal Nova Viagem (com paradas intermediárias por dia) -->
    <Teleport to="body">
      <div
        v-if="showNewTripModal"
        class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="Nova Viagem"
      >
        <form
          class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl my-auto"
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

          <button
            type="button"
            class="w-full min-h-10 px-3 rounded-xl bg-amber-400/10 border border-amber-400/40 hover:bg-amber-400/20 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            @click="openAiPlannerFromNewModal"
          >
            <Sparkles class="w-3.5 h-3.5 text-amber-300" />
            Prefere montar tudo automaticamente com IA?
          </button>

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
                placeholder="Ex.: Curitiba via Rota da Serpente"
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
                  Destino final
                </label>
                <input
                  id="trip-dest"
                  v-model="newDestino"
                  type="text"
                  placeholder="Ex.: Curitiba"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="trip-start-date" class="block text-xs font-semibold text-slate-300">
                  Data de saída (opc.)
                </label>
                <input
                  id="trip-start-date"
                  v-model="newDataPrevistaInicio"
                  type="date"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div class="space-y-1">
                <label for="trip-end-date" class="block text-xs font-semibold text-slate-300">
                  Data de chegada (opc.)
                </label>
                <input
                  id="trip-end-date"
                  v-model="newDataPrevistaFim"
                  type="date"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <!-- Paradas intermediárias já no planejamento -->
            <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-200">
                  Paradas intermediárias (opcional)
                </span>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/50 text-cyan-300 text-[11px] font-bold inline-flex items-center gap-1"
                  @click="addIntermediateStopDraft"
                >
                  <Plus class="w-3 h-3" />
                  Parada
                </button>
              </div>

              <p v-if="newIntermediateStops.length === 0" class="text-[11px] text-slate-500">
                Ex.: Maringá (Dia 1), Rota da Serpente (Dia 2)...
              </p>

              <div
                v-for="(draft, idx) in newIntermediateStops"
                :key="idx"
                class="grid grid-cols-12 gap-1.5 items-center"
              >
                <input
                  v-model="draft.titulo"
                  type="text"
                  :placeholder="`Parada ${idx + 1}`"
                  class="col-span-6 min-h-10 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-50"
                />
                <select
                  v-model="draft.tipo"
                  class="col-span-3 min-h-10 px-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option v-for="opt in TRIP_STOP_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
                <select
                  v-model.number="draft.diaNumero"
                  class="col-span-2 min-h-10 px-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option v-for="d in 10" :key="d" :value="d">D{{ d }}</option>
                </select>
                <button
                  type="button"
                  class="col-span-1 text-slate-500 hover:text-red-400 flex justify-center"
                  aria-label="Remover parada intermediária"
                  @click="removeIntermediateStopDraft(idx)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="trip-km" class="block text-xs font-semibold text-slate-300">
                  Km estimado (opc.)
                </label>
                <input
                  id="trip-km"
                  v-model="newKmEstimadoStr"
                  type="text"
                  inputmode="numeric"
                  placeholder="Ex.: 1150"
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
                  placeholder="Ex.: Bate-volta / Serra"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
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

    <!-- Modal Editar Viagem (datas, rota, km e observações) -->
    <Teleport to="body">
      <div
        v-if="showEditTripModal"
        class="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs overflow-y-auto pt-safe pb-safe p-4 flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="Editar Viagem"
      >
        <form
          class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl my-auto"
          @submit.prevent="handleSaveEditTrip"
        >
          <div class="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 class="text-lg font-extrabold text-slate-50">Editar Viagem</h2>
            <button
              type="button"
              class="min-h-10 min-w-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center"
              @click="showEditTripModal = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="space-y-3">
            <div class="space-y-1">
              <label for="edit-trip-title" class="block text-xs font-semibold text-slate-300">
                Título da viagem *
              </label>
              <input
                id="edit-trip-title"
                v-model="editTitulo"
                type="text"
                required
                class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="edit-trip-origin" class="block text-xs font-semibold text-slate-300">
                  Origem
                </label>
                <input
                  id="edit-trip-origin"
                  v-model="editOrigem"
                  type="text"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div class="space-y-1">
                <label for="edit-trip-dest" class="block text-xs font-semibold text-slate-300">
                  Destino final
                </label>
                <input
                  id="edit-trip-dest"
                  v-model="editDestino"
                  type="text"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="edit-trip-start-date" class="block text-xs font-semibold text-slate-300">
                  Data de saída (opc.)
                </label>
                <input
                  id="edit-trip-start-date"
                  v-model="editDataPrevistaInicio"
                  type="date"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div class="space-y-1">
                <label for="edit-trip-end-date" class="block text-xs font-semibold text-slate-300">
                  Data de chegada (opc.)
                </label>
                <input
                  id="edit-trip-end-date"
                  v-model="editDataPrevistaFim"
                  type="date"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="edit-trip-km" class="block text-xs font-semibold text-slate-300">
                  Km estimado (opc.)
                </label>
                <input
                  id="edit-trip-km"
                  v-model="editKmEstimadoStr"
                  type="text"
                  inputmode="numeric"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 tabular-nums focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div class="space-y-1">
                <label for="edit-trip-obs" class="block text-xs font-semibold text-slate-300">
                  Observações
                </label>
                <input
                  id="edit-trip-obs"
                  v-model="editObs"
                  type="text"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              class="min-h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
              @click="showEditTripModal = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="savingEditTrip || !editTitulo.trim()"
              class="min-h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-45"
            >
              <LoaderCircle v-if="savingEditTrip" class="w-4 h-4 animate-spin" />
              {{ savingEditTrip ? 'Salvando...' : 'Salvar' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <TripAiPlannerModal
      v-if="activeVehicle"
      v-model="showAiPlannerModal"
      :vehicle="activeVehicle"
      :media-km-por-l="summary.mediaGeralKmPorL"
      :safe-autonomy-km="safeAutonomyKm"
      :is-online="isOnline"
      @created="handleAiTripCreated"
    />

    <FuelEntryModal
      v-model="isFuelModalOpen"
      :editing-entry="editingEntry"
      :default-trip-id="selectedTrip?.id ?? null"
      @saved="handleFuelSavedFromTrip"
    />
  </div>
</template>
