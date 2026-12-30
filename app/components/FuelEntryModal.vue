<script setup lang="ts">
import {
  AlertTriangle,
  ArrowRightLeft,
  Bike,
  Camera,
  Car,
  Check,
  Image as ImageIcon,
  LoaderCircle,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-vue-next'
import {
  FUEL_TYPE_OPTIONS,
  calculateFuelHistory,
  estimateFuelPreview,
  extractRecentStations,
  findChronologicalOdoBounds,
  findLastFuelType,
  findLastPriceForFuel,
  getAcceptedFuelTypes,
  getFuelTypeLabel,
  isFuelAcceptedByVehicle,
  parseOdoKmInput,
  parsePtBrNumber,
  recalculateFuelTriangle,
  suggestTankFillStatus,
  validateFuelEntry,
  type FuelEntryRecord,
  type FuelTriangleField,
  type FuelType,
  type PanelFuelGaugeLevel,
  type VehicleCapacityInfo,
} from '~/utils/fuelCalculations'
import type { ProcessedFuelPhoto } from '~/composables/useImageExif'
import type { FuelSavedEventPayload } from '~/utils/tripDynamics'
import {
  applyOcrRolesToPhotos,
  cyclePhotoRole,
  getPhotoRoleLabel,
  resolvePhotoBlobsForSave,
  type FuelPhotoRole,
  type OcrImageRole,
} from '~/utils/fuelPhotos'

interface OcrApiResponse {
  litros: number | null
  preco_litro: number | null
  valor_pago: number | null
  odo_km: number | null
  pressao_dianteiro: number | null
  pressao_traseiro: number | null
  bateria_volts: number | null
  avg_painel: string | null
  nivel_tanque_painel?: PanelFuelGaugeLevel
  tipo_combustivel: FuelType | null
  posto_nome: string | null
  image_roles?: OcrImageRole[]
}

interface AttachedPhotoItem {
  id: string
  photo: ProcessedFuelPhoto
  role: FuelPhotoRole
}

const MAX_PHOTOS = 2

const props = defineProps<{
  editingEntry?: FuelEntryRecord | null
  defaultTripId?: string | null
  defaultParadaId?: string | null
  defaultPostoNome?: string | null
}>()

const isOpen = defineModel<boolean>({ required: true })

const emit = defineEmits<{
  saved: [result: FuelSavedEventPayload]
  deleted: [entryId: string]
}>()

const { vehicles, activeVehicle, selectVehicle, hydrateVehiclesFromCache } = useActiveVehicle()
const { isOnline } = useNetworkStatus()
const { processImageFile, revokePhotoPreview } = useImageExif()
const { saveFuelEntry, updateFuelEntry } = useFuelQueue()
const { combinedEntries, deleteFuelEntry } = useFuelStats()
const { trips, activeTrip, fetchTrips } = useTrips()

const cameraInputRef = ref<HTMLInputElement | null>(null)
const galleryInputRef = ref<HTMLInputElement | null>(null)

const selectedVehicleId = ref<string>('')

const attachedPhotos = ref<AttachedPhotoItem[]>([])
const processingPhotos = ref(false)
const photoLimitNotice = ref<string | null>(null)
const ocrLoading = ref(false)
const ocrError = ref<string | null>(null)
const ocrApplied = ref(false)
const ocrDetectedFuelLabel = ref<string | null>(null)
const ocrFuelNotDetected = ref(false)
const ocrIncompatibleFuel = ref<FuelType | null>(null)
const ocrPanelGaugeLevel = ref<PanelFuelGaugeLevel>(null)
const tankSuggestionDismissed = ref(false)

const hasBombaDetected = computed(() => {
  return (
    attachedPhotos.value.some((p) => p.role === 'bomba' || p.role === 'ambos') ||
    Boolean(props.editingEntry?.foto_bomba_url)
  )
})

const hasPainelDetected = computed(() => {
  return (
    attachedPhotos.value.some((p) => p.role === 'painel' || p.role === 'ambos') ||
    Boolean(props.editingEntry?.foto_painel_url)
  )
})

const canAddMorePhotos = computed(() => attachedPhotos.value.length < MAX_PHOTOS)

const precoLitroStr = ref('')
const valorPagoStr = ref('')
const litrosStr = ref('')
const autoCalculatedField = ref<FuelTriangleField | null>(null)

const tipoCombustivel = ref<FuelType>('gasolina_comum')
const odoKmStr = ref('')
const showTripHelper = ref(false)
const tripKmStr = ref('')
const tanqueCheio = ref(true)
const faltaPainel = ref(false)
const dataStr = ref('')
const horaStr = ref('')
const dateInputRef = ref<HTMLInputElement | null>(null)
const dateEditedManually = ref(false)
const postoNome = ref('')
const observacoes = ref('')
const selectedViagemId = ref('')
const pressaoDianteiroStr = ref('')
const pressaoTraseiroStr = ref('')
const bateriaVoltsStr = ref('')
const avgPainelStr = ref('')
const showTelemetryFields = ref(false)
const confirmIncompatibleTank = ref(false)

const saving = ref(false)
const deleting = ref(false)
const confirmDelete = ref(false)
const submitError = ref<string | null>(null)
const attemptedSubmit = ref(false)
const valorInputRef = ref<HTMLInputElement | null>(null)
const litrosInputRef = ref<HTMLInputElement | null>(null)
const odoInputRef = ref<HTMLInputElement | null>(null)
const tankConfirmRef = ref<HTMLElement | null>(null)

const isEditing = computed(() => Boolean(props.editingEntry))
const isEditingMarcoInicial = computed(() => Boolean(props.editingEntry && props.editingEntry.litros === null))

function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function toTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatNumberPtBr(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',')
}

function isFuelType(val: string | null | undefined): val is FuelType {
  return FUEL_TYPE_OPTIONS.some((opt) => opt.value === val)
}

function loadSavedFuelType(vehicleId: string): FuelType {
  const vehicle = vehicles.value.find((v) => v.id === vehicleId) ?? null
  const accepted = getAcceptedFuelTypes(vehicle)
  const fallback = accepted[0] ?? 'gasolina_comum'
  const historyFuel = vehicleId ? findLastFuelType(combinedEntries.value, vehicleId) : null
  const historyFallback = historyFuel && accepted.includes(historyFuel) ? historyFuel : fallback

  if (!import.meta.client || !vehicleId) {
    return historyFallback
  }
  try {
    const stored = localStorage.getItem(`meus_veiculos:last_fuel_type:${vehicleId}`)
    if (isFuelType(stored) && accepted.includes(stored)) {
      return stored
    }
    return historyFallback
  } catch {
    return historyFallback
  }
}

function persistFuelType(vehicleId: string, fuel: FuelType) {
  if (!import.meta.client || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`meus_veiculos:last_fuel_type:${vehicleId}`, fuel)
  } catch {
    // Ignora erro de localStorage
  }
}

function clearPhotos() {
  for (const item of attachedPhotos.value) {
    revokePhotoPreview(item.photo.previewUrl)
  }
  attachedPhotos.value = []
  photoLimitNotice.value = null
}

function initializeForm() {
  clearPhotos()
  const editing = props.editingEntry

  if (editing) {
    selectedVehicleId.value = editing.veiculo_id
    tipoCombustivel.value = isFuelType(editing.tipo_combustivel)
      ? editing.tipo_combustivel
      : loadSavedFuelType(editing.veiculo_id)
    precoLitroStr.value =
      editing.preco_litro !== null && editing.preco_litro !== undefined
        ? formatNumberPtBr(Number(editing.preco_litro), 3)
        : ''
    valorPagoStr.value = formatNumberPtBr(Number(editing.valor_pago), 2)
    litrosStr.value =
      editing.litros !== null && editing.litros !== undefined
        ? formatNumberPtBr(Number(editing.litros), 3)
        : ''
    autoCalculatedField.value = null
    faltaPainel.value = editing.falta_painel
    odoKmStr.value =
      editing.odo_km !== null && editing.odo_km !== undefined ? String(editing.odo_km) : ''
    tanqueCheio.value = editing.tanque_cheio
    const parsedDate = new Date(editing.data_hora)
    const refDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate
    dataStr.value = toDateInputValue(refDate)
    horaStr.value = toTimeInputValue(refDate)
    dateEditedManually.value = true
    postoNome.value = editing.posto_nome ?? ''
    observacoes.value = editing.observacoes ?? ''
    selectedViagemId.value = editing.viagem_id ?? ''
    pressaoDianteiroStr.value =
      editing.pressao_dianteiro_psi !== null && editing.pressao_dianteiro_psi !== undefined
        ? formatNumberPtBr(Number(editing.pressao_dianteiro_psi), 1).replace(',0', '')
        : ''
    pressaoTraseiroStr.value =
      editing.pressao_traseiro_psi !== null && editing.pressao_traseiro_psi !== undefined
        ? formatNumberPtBr(Number(editing.pressao_traseiro_psi), 1).replace(',0', '')
        : ''
    bateriaVoltsStr.value =
      editing.bateria_volts !== null && editing.bateria_volts !== undefined
        ? formatNumberPtBr(Number(editing.bateria_volts), 1)
        : ''
    avgPainelStr.value = editing.avg_painel ?? ''
    showTelemetryFields.value = Boolean(
      pressaoDianteiroStr.value ||
        pressaoTraseiroStr.value ||
        bateriaVoltsStr.value ||
        avgPainelStr.value,
    )
  } else {
    if (vehicles.value.length === 0) {
      hydrateVehiclesFromCache()
    }
    const initialVehicleId = activeVehicle.value?.id ?? vehicles.value[0]?.id ?? ''
    selectedVehicleId.value = initialVehicleId
    tipoCombustivel.value = loadSavedFuelType(initialVehicleId)
    precoLitroStr.value = ''
    valorPagoStr.value = ''
    litrosStr.value = ''
    autoCalculatedField.value = null
    odoKmStr.value = ''
    tanqueCheio.value = true
    faltaPainel.value = false
    const now = new Date()
    dataStr.value = toDateInputValue(now)
    horaStr.value = toTimeInputValue(now)
    dateEditedManually.value = false
    postoNome.value = props.defaultPostoNome?.trim() || ''
    observacoes.value = ''
    const preferredTrip =
      props.defaultTripId ||
      (activeTrip.value?.veiculo_id === initialVehicleId ? activeTrip.value.id : '')
    selectedViagemId.value = preferredTrip
    pressaoDianteiroStr.value = ''
    pressaoTraseiroStr.value = ''
    bateriaVoltsStr.value = ''
    avgPainelStr.value = ''
    showTelemetryFields.value = false
  }

  confirmIncompatibleTank.value = false
  showTripHelper.value = false
  tripKmStr.value = ''
  ocrLoading.value = false
  ocrError.value = null
  ocrApplied.value = false
  ocrDetectedFuelLabel.value = null
  ocrFuelNotDetected.value = false
  ocrIncompatibleFuel.value = null
  ocrPanelGaugeLevel.value = null
  tankSuggestionDismissed.value = false
  saving.value = false
  deleting.value = false
  confirmDelete.value = false
  submitError.value = null
  attemptedSubmit.value = false
}

watch(isOpen, (open) => {
  if (open) {
    initializeForm()
    if (selectedVehicleId.value) {
      void fetchTrips(selectedVehicleId.value)
    }
  } else {
    clearPhotos()
  }
})

watch(selectedVehicleId, (vid) => {
  confirmIncompatibleTank.value = false
  if (!vid) {
    return
  }
  const belongsToTarget = trips.value.some(
    (t) => t.id === selectedViagemId.value && t.veiculo_id === vid,
  )
  if (!belongsToTarget && !isEditing.value) {
    const activeForVid = trips.value.find(
      (t) => t.veiculo_id === vid && t.status === 'em_andamento',
    )
    selectedViagemId.value = activeForVid?.id ?? ''
  }
  void fetchTrips(vid)
  const targetVehicle = vehicles.value.find((v) => v.id === vid) ?? null
  if (ocrIncompatibleFuel.value && isFuelAcceptedByVehicle(ocrIncompatibleFuel.value, targetVehicle)) {
    tipoCombustivel.value = ocrIncompatibleFuel.value
    ocrDetectedFuelLabel.value = getFuelTypeLabel(ocrIncompatibleFuel.value)
    ocrIncompatibleFuel.value = null
    return
  }
  if (!isEditing.value) {
    tipoCombustivel.value = loadSavedFuelType(vid)
  } else if (!isFuelAcceptedByVehicle(tipoCombustivel.value, targetVehicle)) {
    tipoCombustivel.value = getAcceptedFuelTypes(targetVehicle)[0] ?? 'gasolina_comum'
  }
})

watch(faltaPainel, (missing) => {
  if (missing) {
    odoKmStr.value = ''
    showTripHelper.value = false
    tripKmStr.value = ''
  }
})

const vehicleTrips = computed(() => {
  if (!selectedVehicleId.value) {
    return []
  }
  return trips.value.filter((t) => t.veiculo_id === selectedVehicleId.value)
})

const selectedVehicle = computed(() => {
  return vehicles.value.find((v) => v.id === selectedVehicleId.value) ?? activeVehicle.value ?? null
})

const acceptedFuelOptions = computed(() => {
  const allowed = getAcceptedFuelTypes(selectedVehicle.value)
  return FUEL_TYPE_OPTIONS.filter(
    (opt) => allowed.includes(opt.value) || (isEditing.value && tipoCombustivel.value === opt.value),
  )
})

const allVehicleCapacities = computed<VehicleCapacityInfo[]>(() => {
  return vehicles.value.map((v) => ({
    id: v.id,
    apelido: v.apelido,
    tipo: v.tipo,
    capacidade_tanque_litros: Number(v.capacidade_tanque_litros),
    combustiveis_aceitos: getAcceptedFuelTypes(v),
  }))
})

onBeforeUnmount(() => {
  clearPhotos()
})

const parsedLitros = computed(() => parsePtBrNumber(litrosStr.value))
const parsedPrecoLitro = computed(() => parsePtBrNumber(precoLitroStr.value))
const parsedValorPago = computed(() => parsePtBrNumber(valorPagoStr.value))
const parsedOdoKm = computed(() => {
  if (faltaPainel.value) {
    return null
  }
  return parseOdoKmInput(odoKmStr.value)
})

const targetDateIso = computed<string>(() => {
  if (!dataStr.value) {
    return new Date().toISOString()
  }
  const local = new Date(`${dataStr.value}T${horaStr.value || '12:00'}`)
  return Number.isNaN(local.getTime()) ? new Date().toISOString() : local.toISOString()
})

const odoBounds = computed(() => {
  const vid = selectedVehicle.value?.id
  if (!vid) {
    return {
      prevOdoKm: null,
      nextOdoKm: null,
      anchorOdoKm: null,
      pendingLiters: 0,
      pendingCost: 0,
      pendingCount: 0,
      nextEntryLitros: null,
      nextEntryValorPago: null,
      nextEntryTanqueCheio: true,
      nextEntryFaltaPainel: false,
    }
  }
  return findChronologicalOdoBounds(
    combinedEntries.value,
    vid,
    targetDateIso.value,
    props.editingEntry?.id ?? null,
  )
})

const recentStations = computed(() => {
  const vid = selectedVehicle.value?.id
  if (!vid) {
    return []
  }
  return extractRecentStations(combinedEntries.value, vid, 4)
})

const lastPriceForFuel = computed(() => {
  const vid = selectedVehicle.value?.id
  if (!vid) {
    return null
  }
  return findLastPriceForFuel(combinedEntries.value, vid, tipoCombustivel.value)
})

const previewEstimate = computed(() => {
  return estimateFuelPreview(
    {
      litros: parsedLitros.value,
      preco_litro: parsedPrecoLitro.value,
      valor_pago: parsedValorPago.value,
      odo_km: parsedOdoKm.value,
      falta_painel: faltaPainel.value,
      tanque_cheio: tanqueCheio.value,
    },
    odoBounds.value,
  )
})

const selectedVehicleHistoricalAvg = computed<number | null>(() => {
  const vid = selectedVehicle.value?.id
  if (!vid) {
    return null
  }
  return calculateFuelHistory(combinedEntries.value, vid).summary.mediaGeralKmPorL
})

const panelCapturedAfterPump = computed<boolean | null>(() => {
  if (attachedPhotos.value.some((p) => p.role === 'ambos')) {
    return null
  }
  const panelPhoto = attachedPhotos.value.find((p) => p.role === 'painel')
  const pumpPhoto = attachedPhotos.value.find((p) => p.role === 'bomba')
  if (!panelPhoto || !pumpPhoto) {
    return null
  }
  if (!panelPhoto.photo.exifDateFound || !pumpPhoto.photo.exifDateFound) {
    return null
  }
  return panelPhoto.photo.capturedAt.getTime() >= pumpPhoto.photo.capturedAt.getTime() - 15_000
})

const tankFillSuggestion = computed(() => {
  if (isEditingMarcoInicial.value || !selectedVehicle.value) {
    return null
  }
  const anchorOdo = odoBounds.value.anchorOdoKm
  const distanciaKm =
    !faltaPainel.value &&
    parsedOdoKm.value !== null &&
    anchorOdo !== null &&
    parsedOdoKm.value > anchorOdo
      ? parsedOdoKm.value - anchorOdo
      : null

  return suggestTankFillStatus({
    litros: parsedLitros.value,
    valorPago: parsedValorPago.value,
    capacidadeTanqueLitros: Number(selectedVehicle.value.capacidade_tanque_litros),
    distanciaKm,
    mediaHistoricaKmPorL: selectedVehicleHistoricalAvg.value,
    pendingLiters: odoBounds.value.pendingLiters,
    panelGaugeLevel: ocrPanelGaugeLevel.value,
    panelCapturedAfterPump: panelCapturedAfterPump.value,
  })
})

function applyTankFillSuggestion() {
  if (!tankFillSuggestion.value) {
    return
  }
  tanqueCheio.value = tankFillSuggestion.value.suggestedTanqueCheio
  tankSuggestionDismissed.value = true
}

function onTriangleInput(changedField: FuelTriangleField) {
  const next = recalculateFuelTriangle(
    changedField,
    {
      preco_litro: parsedPrecoLitro.value,
      valor_pago: parsedValorPago.value,
      litros: parsedLitros.value,
    },
    autoCalculatedField.value,
  )

  autoCalculatedField.value = next.autoField

  if (next.autoField === 'litros' && next.litros !== null) {
    litrosStr.value = formatNumberPtBr(next.litros, 3)
  } else if (next.autoField === 'valor_pago' && next.valor_pago !== null) {
    valorPagoStr.value = formatNumberPtBr(next.valor_pago, 2)
  } else if (next.autoField === 'preco_litro' && next.preco_litro !== null) {
    precoLitroStr.value = formatNumberPtBr(next.preco_litro, 3)
  }
}

function applyLastPrice() {
  if (lastPriceForFuel.value === null) {
    return
  }
  precoLitroStr.value = formatNumberPtBr(lastPriceForFuel.value, 3)
  onTriangleInput('preco_litro')
}

const validation = computed(() => {
  const current: VehicleCapacityInfo = selectedVehicle.value
    ? {
        id: selectedVehicle.value.id,
        apelido: selectedVehicle.value.apelido,
        tipo: selectedVehicle.value.tipo,
        capacidade_tanque_litros: Number(selectedVehicle.value.capacidade_tanque_litros),
        combustiveis_aceitos: getAcceptedFuelTypes(selectedVehicle.value),
      }
    : {
        id: 'none',
        apelido: 'Veículo',
        tipo: 'moto',
        capacidade_tanque_litros: 20,
        combustiveis_aceitos: DEFAULT_GASOLINE_FUELS,
      }

  const baseInput = {
    litros: isEditingMarcoInicial.value && !litrosStr.value.trim() ? 1 : parsedLitros.value,
    preco_litro: parsedPrecoLitro.value,
    valor_pago: parsedValorPago.value,
    odo_km: parsedOdoKm.value,
    falta_painel: faltaPainel.value,
    tanque_cheio: tanqueCheio.value,
    tipo_combustivel: isEditingMarcoInicial.value ? null : tipoCombustivel.value,
  }

  return validateFuelEntry(baseInput, current, allVehicleCapacities.value, odoBounds.value.prevOdoKm, {
    nextOdoKm: odoBounds.value.nextOdoKm,
    targetDateIso: targetDateIso.value,
    existingEntries: combinedEntries.value,
    excludeEntryId: props.editingEntry?.id ?? null,
    lastPriceForFuel: lastPriceForFuel.value,
    previewKmPorLitro: previewEstimate.value.kmPorLitro,
    previewDistanceKm: previewEstimate.value.distanciaKm,
    previewNextDistanceKm: previewEstimate.value.nextSegmentDistanceKm,
    previewNextKmPorLitro: previewEstimate.value.nextSegmentKmPorLitro,
    pendingCount: odoBounds.value.pendingCount,
  })
})

const smartWarnings = computed(() => {
  const list: string[] = []
  if (validation.value.pricePerLiterWarning) {
    list.push(validation.value.pricePerLiterWarning)
  }
  if (validation.value.unrealisticConsumptionWarning) {
    list.push(validation.value.unrealisticConsumptionWarning)
  }
  if (validation.value.futureDateWarning) {
    list.push(validation.value.futureDateWarning)
  }
  if (validation.value.possibleDuplicateWarning) {
    list.push(validation.value.possibleDuplicateWarning)
  }
  return list
})

const canSubmit = computed(() => {
  if (!selectedVehicle.value || saving.value || deleting.value) {
    return false
  }
  if (!validation.value.isValid) {
    return false
  }
  if (validation.value.tankIncompatible && !confirmIncompatibleTank.value) {
    return false
  }
  return true
})

async function handlePhotosSelect(event: Event) {
  const target = event.target as HTMLInputElement
  const rawFiles = Array.from(target.files ?? [])
  target.value = ''
  if (rawFiles.length === 0) {
    return
  }

  const remaining = MAX_PHOTOS - attachedPhotos.value.length
  if (remaining <= 0) {
    photoLimitNotice.value = 'Máximo de 2 fotos por abastecimento.'
    return
  }

  const files = rawFiles.slice(0, remaining)
  photoLimitNotice.value =
    rawFiles.length > remaining
      ? 'Máximo de 2 fotos por abastecimento (mantidas as 2 primeiras).'
      : null

  processingPhotos.value = true
  ocrError.value = null
  let exifAppliedInBatch = false

  try {
    for (const file of files) {
      const processed = await processImageFile(file)
      attachedPhotos.value.push({
        id: crypto.randomUUID(),
        photo: processed,
        role: 'auto',
      })

      if (processed.exifDateFound && !dateEditedManually.value && !exifAppliedInBatch) {
        dataStr.value = toDateInputValue(processed.capturedAt)
        horaStr.value = toTimeInputValue(processed.capturedAt)
        exifAppliedInBatch = true
      }
    }
  } catch (err) {
    ocrError.value = err instanceof Error ? err.message : 'Erro ao processar a foto selecionada.'
  } finally {
    processingPhotos.value = false
  }
}

function removePhotoById(id: string) {
  const idx = attachedPhotos.value.findIndex((item) => item.id === id)
  if (idx === -1) {
    return
  }
  const [removed] = attachedPhotos.value.splice(idx, 1)
  if (removed) {
    revokePhotoPreview(removed.photo.previewUrl)
  }
  photoLimitNotice.value = null
}

function handleCyclePhotoRole(id: string) {
  attachedPhotos.value = cyclePhotoRole(attachedPhotos.value, id)
  const updated = attachedPhotos.value.find((item) => item.id === id)
  if (updated?.role === 'painel' || updated?.role === 'ambos') {
    faltaPainel.value = false
  }
}

function getRoleBadgeClass(role: FuelPhotoRole): string {
  switch (role) {
    case 'bomba':
      return 'bg-cyan-500/90 text-slate-950 border-cyan-300'
    case 'painel':
      return 'bg-amber-400/95 text-slate-950 border-amber-200'
    case 'ambos':
      return 'bg-emerald-400/95 text-slate-950 border-emerald-200'
    default:
      return 'bg-slate-900/90 text-slate-200 border-slate-600'
  }
}

function formatKb(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`
}

function formatExifDateTime(date: Date): string {
  return date
    .toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(',', '')
}

async function runOcr() {
  if (attachedPhotos.value.length === 0) {
    return
  }
  if (!isOnline.value) {
    ocrError.value = 'Você está offline. Preencha os números manualmente abaixo para salvar na fila.'
    return
  }

  ocrLoading.value = true
  ocrError.value = null
  ocrApplied.value = false
  ocrDetectedFuelLabel.value = null
  ocrFuelNotDetected.value = false
  ocrIncompatibleFuel.value = null
  ocrPanelGaugeLevel.value = null
  tankSuggestionDismissed.value = false

  try {
    const result = await $fetch<OcrApiResponse>('/api/ocr-abastecimento', {
      method: 'POST',
      body: {
        images: attachedPhotos.value.map((item) => ({
          base64: item.photo.base64,
          mimeType: item.photo.mimeType,
        })),
      },
    })

    if (Array.isArray(result.image_roles) && result.image_roles.length > 0) {
      attachedPhotos.value = applyOcrRolesToPhotos(attachedPhotos.value, result.image_roles)
    }

    autoCalculatedField.value = null
    if (result.litros !== null) {
      litrosStr.value = formatNumberPtBr(result.litros, 3)
    }
    if (result.preco_litro !== null) {
      precoLitroStr.value = formatNumberPtBr(result.preco_litro, 3)
    }
    if (result.valor_pago !== null) {
      valorPagoStr.value = formatNumberPtBr(result.valor_pago, 2)
    }
    if (result.odo_km !== null) {
      faltaPainel.value = false
      odoKmStr.value = String(result.odo_km)
    }
    if (result.posto_nome && !postoNome.value.trim()) {
      postoNome.value = result.posto_nome
    }
    if (result.tipo_combustivel && isFuelType(result.tipo_combustivel)) {
      ocrFuelNotDetected.value = false
      if (isFuelAcceptedByVehicle(result.tipo_combustivel, selectedVehicle.value)) {
        tipoCombustivel.value = result.tipo_combustivel
        ocrDetectedFuelLabel.value = getFuelTypeLabel(result.tipo_combustivel)
      } else {
        ocrIncompatibleFuel.value = result.tipo_combustivel
      }
    } else if (attachedPhotos.value.some((p) => p.role === 'bomba' || p.role === 'ambos' || p.role === 'auto')) {
      ocrFuelNotDetected.value = true
    }

    if (result.pressao_dianteiro !== null) {
      pressaoDianteiroStr.value = formatNumberPtBr(result.pressao_dianteiro, 1).replace(',0', '')
      showTelemetryFields.value = true
    }
    if (result.pressao_traseiro !== null) {
      pressaoTraseiroStr.value = formatNumberPtBr(result.pressao_traseiro, 1).replace(',0', '')
      showTelemetryFields.value = true
    }
    if (result.bateria_volts !== null) {
      bateriaVoltsStr.value = formatNumberPtBr(result.bateria_volts, 1)
      showTelemetryFields.value = true
    }
    if (result.avg_painel) {
      avgPainelStr.value = result.avg_painel
      showTelemetryFields.value = true
    }

    ocrPanelGaugeLevel.value = result.nivel_tanque_painel ?? null
    ocrApplied.value = true
  } catch (err) {
    const fetchErr = err as { data?: { message?: string; statusMessage?: string }; statusMessage?: string }
    const message =
      fetchErr?.data?.message ||
      fetchErr?.data?.statusMessage ||
      fetchErr?.statusMessage ||
      (err instanceof Error ? err.message : 'Não foi possível ler as imagens.')
    ocrError.value = `OCR indisponível (${message}). Você pode preencher manualmente abaixo.`
  } finally {
    ocrLoading.value = false
  }
}

function handleSwitchVehicle(vehicleId: string) {
  selectedVehicleId.value = vehicleId
  confirmIncompatibleTank.value = false
}

const ocrIncompatibleVehicles = computed(() => {
  if (!ocrIncompatibleFuel.value || !selectedVehicle.value) {
    return []
  }
  return allVehicleCapacities.value.filter(
    (v) => v.id !== selectedVehicle.value?.id && isFuelAcceptedByVehicle(ocrIncompatibleFuel.value, v),
  )
})

function onTripInput() {
  const prev = odoBounds.value.prevOdoKm
  if (prev === null) {
    return
  }
  const trip = parsePtBrNumber(tripKmStr.value)
  if (trip === null || trip < 0) {
    return
  }
  odoKmStr.value = String(Math.round(prev + trip))
}

function focusDateField() {
  dateInputRef.value?.focus()
  dateInputRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function focusFirstInvalidField() {
  const v = validation.value
  let target: HTMLElement | null = null
  if (v.errors.some((e) => e.toLowerCase().includes('valor pago'))) {
    target = valorInputRef.value
  } else if (v.errors.some((e) => e.toLowerCase().includes('litragem'))) {
    target = litrosInputRef.value
  } else if (v.odoError) {
    target = odoInputRef.value
  } else if (v.tankIncompatible && !confirmIncompatibleTank.value) {
    target = tankConfirmRef.value
  }
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (target instanceof HTMLInputElement && !target.disabled) {
      target.focus({ preventScroll: true })
    }
  }
}

function markFaltaPainelQuick() {
  faltaPainel.value = true
  submitError.value = null
}

async function handleSave() {
  submitError.value = null
  if (saving.value || deleting.value) {
    return
  }
  if (!selectedVehicle.value) {
    hydrateVehiclesFromCache()
    if (!selectedVehicleId.value) {
      selectedVehicleId.value = activeVehicle.value?.id ?? vehicles.value[0]?.id ?? ''
    }
  }
  const vehicle = selectedVehicle.value
  if (!vehicle) {
    submitError.value = 'Nenhum veículo selecionado. Cadastre ou selecione um veículo.'
    return
  }
  if (!canSubmit.value) {
    attemptedSubmit.value = true
    if (validation.value.tankIncompatible && !confirmIncompatibleTank.value && validation.value.isValid) {
      submitError.value =
        'Confirme acima que deseja salvar esta litragem acima da capacidade do tanque, ou troque de veículo.'
    } else {
      submitError.value = 'Revise os campos destacados antes de salvar.'
    }
    await nextTick()
    focusFirstInvalidField()
    return
  }

  saving.value = true
  try {
    const gpsNote = attachedPhotos.value.find((item) => item.photo.gps)?.photo.gps ?? null
    let finalObs = observacoes.value.trim()
    if (gpsNote && !finalObs.includes('GPS:')) {
      const gpsLabel = `GPS: ${gpsNote.latitude.toFixed(5)}, ${gpsNote.longitude.toFixed(5)}`
      finalObs = finalObs ? `${finalObs} | ${gpsLabel}` : gpsLabel
    }

    if (!isEditingMarcoInicial.value) {
      persistFuelType(vehicle.id, tipoCombustivel.value)
    }

    const resolvedBlobs = resolvePhotoBlobsForSave(
      attachedPhotos.value.map((item) => ({
        id: item.id,
        role: item.role,
        blob: item.photo.blob,
      })),
      {
        isEditing: Boolean(props.editingEntry),
        hasExistingBomba: Boolean(props.editingEntry?.foto_bomba_url),
        hasExistingPainel: Boolean(props.editingEntry?.foto_painel_url),
      },
    )

    const parsedFrontPsi = parsePtBrNumber(pressaoDianteiroStr.value)
    const parsedRearPsi = parsePtBrNumber(pressaoTraseiroStr.value)
    const parsedBatteryVolts = parsePtBrNumber(bateriaVoltsStr.value)

    const resolvedParadaId = props.editingEntry
      ? selectedViagemId.value
        ? (props.editingEntry.parada_id ?? null)
        : null
      : selectedViagemId.value &&
          props.defaultTripId &&
          selectedViagemId.value === props.defaultTripId
        ? props.defaultParadaId || null
        : null

    const commonFields = {
      veiculo_id: vehicle.id,
      viagem_id: selectedViagemId.value || null,
      parada_id: resolvedParadaId,
      data_hora: targetDateIso.value,
      odo_km: faltaPainel.value ? null : parsedOdoKm.value,
      litros: isEditingMarcoInicial.value && !litrosStr.value.trim() ? null : parsedLitros.value,
      preco_litro: parsedPrecoLitro.value,
      valor_pago: parsedValorPago.value ?? 0,
      tanque_cheio: tanqueCheio.value,
      tipo_combustivel: isEditingMarcoInicial.value && !litrosStr.value.trim() ? null : tipoCombustivel.value,
      falta_painel: faltaPainel.value,
      posto_nome: postoNome.value.trim() || null,
      observacoes: finalObs || null,
      pressao_dianteiro_psi:
        parsedFrontPsi !== null && parsedFrontPsi > 0 && parsedFrontPsi <= 150
          ? Number(parsedFrontPsi.toFixed(1))
          : null,
      pressao_traseiro_psi:
        parsedRearPsi !== null && parsedRearPsi > 0 && parsedRearPsi <= 150
          ? Number(parsedRearPsi.toFixed(1))
          : null,
      bateria_volts:
        parsedBatteryVolts !== null && parsedBatteryVolts > 0 && parsedBatteryVolts <= 30
          ? Number(parsedBatteryVolts.toFixed(1))
          : null,
      avg_painel: avgPainelStr.value.trim() || null,
    }

    if (props.editingEntry) {
      const updated = await updateFuelEntry(props.editingEntry.id, {
        payload: commonFields,
        bombaBlob: resolvedBlobs.bombaBlob,
        painelBlob: resolvedBlobs.painelBlob,
        existingPhotoUrls: {
          foto_bomba_url: props.editingEntry.foto_bomba_url,
          foto_painel_url: props.editingEntry.foto_painel_url,
        },
      })

      if (vehicle.id !== activeVehicle.value?.id) {
        selectVehicle(vehicle.id)
      }

      isOpen.value = false
      emit('saved', {
        id: props.editingEntry.id,
        status: updated.status,
        vehicleId: vehicle.id,
        isEdit: true,
        viagemId: commonFields.viagem_id,
        paradaId: resolvedParadaId,
        odoKm: commonFields.odo_km,
        litros: commonFields.litros,
        tanqueCheio: commonFields.tanque_cheio,
        postoNome: commonFields.posto_nome,
        dataHora: commonFields.data_hora,
        exifGps: gpsNote,
      })
      return
    }

    const result = await saveFuelEntry({
      payload: commonFields,
      bombaBlob: resolvedBlobs.bombaBlob ?? null,
      painelBlob: resolvedBlobs.painelBlob ?? null,
    })

    if (vehicle.id !== activeVehicle.value?.id) {
      selectVehicle(vehicle.id)
    }

    isOpen.value = false
    emit('saved', {
      id: result.id,
      status: result.status,
      vehicleId: vehicle.id,
      isEdit: false,
      viagemId: commonFields.viagem_id,
      paradaId: resolvedParadaId,
      odoKm: commonFields.odo_km,
      litros: commonFields.litros,
      tanqueCheio: commonFields.tanque_cheio,
      postoNome: commonFields.posto_nome,
      dataHora: commonFields.data_hora,
      exifGps: gpsNote,
    })
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Erro ao salvar abastecimento.'
  } finally {
    saving.value = false
  }
}

async function handleDelete() {
  if (!props.editingEntry || deleting.value) {
    return
  }

  deleting.value = true
  submitError.value = null
  try {
    const id = props.editingEntry.id
    await deleteFuelEntry(props.editingEntry)
    isOpen.value = false
    emit('deleted', id)
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Erro ao excluir abastecimento.'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 bg-slate-950 text-slate-50 overflow-y-auto pt-safe pb-safe"
      role="dialog"
      aria-modal="true"
      :aria-label="isEditing ? 'Editar abastecimento' : 'Novo abastecimento'"
    >
      <div class="w-full max-w-lg mx-auto px-4 py-4 space-y-5 pb-12">
        <!-- Cabeçalho -->
        <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 class="text-xl font-extrabold text-slate-50">
              {{ isEditing ? 'Editar Abastecimento' : 'Novo Abastecimento' }}
            </h2>
            <p class="text-xs text-slate-400">
              {{
                isEditing
                  ? 'Corrija os dados e o consumo será recalculado na hora'
                  : 'Anexe até 2 fotos (a IA identifica bomba e painel) ou preencha manual'
              }}
            </p>
          </div>
          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300 hover:text-slate-50"
            aria-label="Fechar"
            @click="isOpen = false"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Seção 1: Veículo selecionado em destaque -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-400">
              Veículo do lançamento
            </span>
            <span v-if="selectedVehicle" class="text-xs text-cyan-300 font-semibold tabular-nums">
              Tanque {{ Number(selectedVehicle.capacidade_tanque_litros).toFixed(1).replace('.', ',') }} L
            </span>
          </div>

          <div v-if="vehicles.length <= 1 && selectedVehicle" class="flex items-center gap-2.5">
            <component
              :is="selectedVehicle.tipo === 'carro' ? Car : Bike"
              class="w-5 h-5 text-cyan-400 shrink-0"
            />
            <span class="font-bold text-base text-slate-50">
              {{ selectedVehicle.apelido }}
            </span>
            <span class="text-xs text-slate-400 truncate">
              {{ selectedVehicle.marca }} {{ selectedVehicle.modelo }}
            </span>
          </div>

          <div v-else class="grid grid-cols-2 gap-2">
            <button
              v-for="v in vehicles"
              :key="v.id"
              type="button"
              class="min-h-12 px-3 rounded-xl border text-left flex items-center gap-2 transition"
              :class="
                selectedVehicleId === v.id
                  ? 'bg-cyan-500/15 border-cyan-400 text-slate-50'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              "
              @click="handleSwitchVehicle(v.id)"
            >
              <component
                :is="v.tipo === 'carro' ? Car : Bike"
                class="w-4 h-4 shrink-0"
                :class="selectedVehicleId === v.id ? 'text-cyan-400' : 'text-slate-400'"
              />
              <span class="font-bold text-sm truncate">{{ v.apelido }}</span>
            </button>
          </div>
        </section>

        <!-- Seção 2: Fotos do Abastecimento (Unificada: até 2 fotos) -->
        <section class="space-y-3">
          <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
            <input
              ref="cameraInputRef"
              type="file"
              accept="image/*"
              capture="environment"
              class="hidden"
              @change="handlePhotosSelect"
            />
            <input
              ref="galleryInputRef"
              type="file"
              accept="image/*"
              multiple
              class="hidden"
              @change="handlePhotosSelect"
            />

            <!-- Cabeçalho da área de fotos + micro-badges de status -->
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Fotos (opcional)
                </span>
                <span class="px-1.5 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] font-bold text-slate-400 tabular-nums">
                  {{ attachedPhotos.length }}/{{ MAX_PHOTOS }}
                </span>
              </div>

              <div class="flex items-center gap-1.5">
                <span
                  class="px-2 py-0.5 rounded-md border text-[10px] font-bold transition"
                  :class="
                    hasBombaDetected
                      ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-300'
                      : 'bg-slate-950 border-slate-800 text-slate-500'
                  "
                >
                  Bomba
                </span>
                <span
                  class="px-2 py-0.5 rounded-md border text-[10px] font-bold transition"
                  :class="
                    hasPainelDetected
                      ? 'bg-amber-500/15 border-amber-400/60 text-amber-300'
                      : 'bg-slate-950 border-slate-800 text-slate-500'
                  "
                >
                  Painel
                </span>
              </div>
            </div>

            <!-- Grid de miniaturas anexadas -->
            <div v-if="attachedPhotos.length > 0" class="grid grid-cols-2 gap-2.5">
              <div
                v-for="(item, index) in attachedPhotos"
                :key="item.id"
                class="rounded-xl bg-slate-950 border border-slate-800 p-2 space-y-1.5"
              >
                <div class="relative">
                  <img
                    :src="item.photo.previewUrl"
                    :alt="`Prévia da foto ${index + 1}`"
                    class="w-full h-28 object-cover rounded-lg border border-slate-700"
                  />

                  <button
                    type="button"
                    class="absolute top-1.5 right-1.5 min-h-8 min-w-8 rounded-lg bg-slate-950/85 border border-slate-700/80 text-slate-200 hover:text-red-400 flex items-center justify-center transition"
                    :aria-label="`Remover foto ${index + 1}`"
                    @click="removePhotoById(item.id)"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    class="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md border text-[11px] font-extrabold shadow-sm transition active:scale-95"
                    :class="getRoleBadgeClass(item.role)"
                    title="Toque para alternar entre Bomba e Painel"
                    @click="handleCyclePhotoRole(item.id)"
                  >
                    {{ getPhotoRoleLabel(item.role) }}
                  </button>
                </div>

                <p class="text-[11px] text-slate-400 tabular-nums">
                  {{ formatKb(item.photo.originalSize) }} → {{ formatKb(item.photo.compressedSize) }}
                </p>
                <p v-if="item.photo.exifDateFound" class="text-[11px] text-cyan-300 font-semibold tabular-nums">
                  EXIF: {{ formatExifDateTime(item.photo.capturedAt) }}
                </p>
                <p v-else class="text-[11px] text-amber-300/90 leading-snug">
                  Sem data EXIF — confira data/hora
                </p>
              </div>
            </div>

            <!-- Barra única de ação: Câmera + Galeria múltipla -->
            <div v-if="canAddMorePhotos" class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                :disabled="processingPhotos"
                class="rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-cyan-400 flex items-center justify-center gap-2 text-xs text-slate-200 font-semibold transition disabled:opacity-50"
                :class="attachedPhotos.length === 0 ? 'min-h-14' : 'min-h-12'"
                @click="cameraInputRef?.click()"
              >
                <LoaderCircle v-if="processingPhotos" class="w-4 h-4 text-cyan-400 animate-spin" />
                <Camera v-else class="w-4 h-4 text-cyan-400" />
                <span>
                  {{
                    processingPhotos
                      ? 'Comprimindo...'
                      : attachedPhotos.length === 0
                        ? 'Tirar foto'
                        : 'Tirar 2ª foto'
                  }}
                </span>
              </button>

              <button
                type="button"
                :disabled="processingPhotos"
                class="rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400 flex items-center justify-center gap-2 text-xs text-slate-200 font-semibold transition disabled:opacity-50"
                :class="attachedPhotos.length === 0 ? 'min-h-14' : 'min-h-12'"
                @click="galleryInputRef?.click()"
              >
                <ImageIcon class="w-4 h-4 text-cyan-400" />
                <span>
                  {{ attachedPhotos.length === 0 ? 'Da galeria (até 2)' : 'Mais 1 da galeria' }}
                </span>
              </button>
            </div>

            <p v-if="photoLimitNotice" class="text-[11px] font-semibold text-amber-300">
              {{ photoLimitNotice }}
            </p>

            <p v-if="attachedPhotos.length === 0" class="text-[11px] text-slate-400 leading-snug">
              {{
                isEditing && (editingEntry?.foto_bomba_url || editingEntry?.foto_painel_url)
                  ? 'Anexe novas fotos se quiser substituir as atuais. A IA identifica bomba e painel automaticamente.'
                  : 'A IA identifica automaticamente qual foto é da bomba e qual é do painel.'
              }}
            </p>
            <p v-else-if="!ocrApplied" class="text-[11px] text-slate-400 leading-snug">
              Toque no selo da foto se quiser definir manualmente entre Bomba e Painel.
            </p>
          </div>

          <!-- Botão OCR Gemini Flash -->
          <div v-if="attachedPhotos.length > 0" class="space-y-2">
            <button
              v-if="isOnline"
              type="button"
              :disabled="ocrLoading || processingPhotos"
              class="w-full min-h-13 px-4 rounded-xl bg-slate-900 border border-cyan-400/60 hover:bg-slate-800 text-cyan-300 font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
              @click="runOcr"
            >
              <LoaderCircle v-if="ocrLoading" class="w-4 h-4 animate-spin" />
              <Sparkles v-else class="w-4 h-4" />
              {{ ocrLoading ? 'Lendo fotos com Gemini Flash...' : 'Extrair dados com IA (Gemini Flash)' }}
            </button>

            <div
              v-else
              class="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2"
            >
              <WifiOff class="w-4 h-4 shrink-0 text-amber-300" />
              <span>Sem conexão — preencha os valores manualmente abaixo; salvaremos na fila offline.</span>
            </div>

            <div
              v-if="ocrApplied"
              class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2 text-xs text-emerald-200 flex items-center gap-2"
            >
              <Check class="w-4 h-4 shrink-0 text-emerald-300" />
              <span>
                Dados extraídos!
                <template v-if="ocrDetectedFuelLabel">
                  Combustível identificado: <strong>{{ ocrDetectedFuelLabel }}</strong>.
                </template>
                <template v-else-if="ocrFuelNotDetected">
                  Combustível não identificado na foto — mantido: <strong>{{ getFuelTypeLabel(tipoCombustivel) }}</strong> (confira abaixo).
                </template>
                Confira os números abaixo antes de salvar.
              </span>
            </div>

            <div
              v-if="ocrError"
              class="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 space-y-1.5"
            >
              <p>{{ ocrError }}</p>
              <NuxtLink
                v-if="ocrError.toLowerCase().includes('limite diário')"
                to="/apoiar"
                class="inline-flex items-center gap-1 font-extrabold text-cyan-300 hover:text-cyan-200 underline"
                @click="isOpen = false"
              >
                Apoiar o projeto e liberar Plano Pro (40 leituras/dia) →
              </NuxtLink>
            </div>
          </div>
        </section>

        <!-- Alerta de Combustível Incompatível (OCR ou edição) -->
        <section
          v-if="(ocrIncompatibleFuel || validation.fuelIncompatible) && selectedVehicle"
          class="rounded-2xl bg-red-500/15 border border-red-400 p-4 space-y-3"
          role="alert"
        >
          <div class="flex items-start gap-2.5">
            <AlertTriangle class="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
            <div class="space-y-1">
              <h3 class="text-sm font-extrabold text-red-200">
                {{ getFuelTypeLabel(ocrIncompatibleFuel ?? tipoCombustivel) }} não aceito em {{ selectedVehicle.apelido }}
              </h3>
              <p class="text-xs text-red-100 leading-relaxed">
                {{ selectedVehicle.apelido }} não está configurado como veículo Flex para este combustível.
                Troque para um veículo compatível abaixo ou ajuste o combustível.
              </p>
            </div>
          </div>

          <div
            v-if="(ocrIncompatibleFuel ? ocrIncompatibleVehicles : validation.fuelCompatibleVehicles).length > 0"
            class="flex flex-col gap-2"
          >
            <button
              v-for="compat in (ocrIncompatibleFuel ? ocrIncompatibleVehicles : validation.fuelCompatibleVehicles)"
              :key="compat.id"
              type="button"
              class="w-full min-h-12 px-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-between gap-2 active:scale-[0.99] transition"
              @click="handleSwitchVehicle(compat.id)"
            >
              <span class="flex items-center gap-2">
                <ArrowRightLeft class="w-4 h-4" />
                Trocar para {{ compat.apelido }}
              </span>
              <span class="text-xs font-bold">Aceita {{ getFuelTypeLabel(ocrIncompatibleFuel ?? tipoCombustivel) }}</span>
            </button>
          </div>

          <button
            v-if="ocrIncompatibleFuel"
            type="button"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-200"
            @click="ocrIncompatibleFuel = null"
          >
            Ignorar e manter em {{ selectedVehicle.apelido }} ({{ getFuelTypeLabel(tipoCombustivel) }})
          </button>
        </section>

        <!-- Alerta de Tanque Incompatível + Atalho Multi-Veículo -->
        <section
          v-if="validation.tankIncompatible && selectedVehicle"
          ref="tankConfirmRef"
          class="rounded-2xl bg-amber-500/15 border border-amber-400 p-4 space-y-3"
          role="alert"
        >
          <div class="flex items-start gap-2.5">
            <AlertTriangle class="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div class="space-y-1">
              <h3 class="text-sm font-extrabold text-amber-200">
                Litragem incompatível com {{ selectedVehicle.apelido }}
              </h3>
              <p class="text-xs text-amber-100 leading-relaxed">
                O volume informado excede o limite de {{ validation.maxTankLiters.toFixed(1).replace('.', ',') }} L
                (tanque de {{ Number(selectedVehicle.capacidade_tanque_litros).toFixed(1).replace('.', ',') }} L + 5%).
              </p>
            </div>
          </div>

          <div v-if="validation.compatibleVehicles.length > 0" class="space-y-2">
            <p class="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Trocar lançamento para veículo compatível:
            </p>
            <div class="flex flex-col gap-2">
              <button
                v-for="compat in validation.compatibleVehicles"
                :key="compat.id"
                type="button"
                class="w-full min-h-12 px-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-between gap-2 active:scale-[0.99] transition"
                @click="handleSwitchVehicle(compat.id)"
              >
                <span class="flex items-center gap-2">
                  <ArrowRightLeft class="w-4 h-4" />
                  Trocar para {{ compat.apelido }}
                </span>
                <span class="tabular-nums text-xs">
                  Tanque {{ compat.capacidade_tanque_litros.toFixed(1).replace('.', ',') }} L
                </span>
              </button>
            </div>
          </div>

          <label class="flex items-center gap-3 min-h-12 px-3 rounded-xl bg-slate-950/80 border border-amber-500/40 cursor-pointer">
            <input
              v-model="confirmIncompatibleTank"
              type="checkbox"
              class="w-5 h-5 accent-amber-400 rounded"
            />
            <span class="text-xs font-semibold text-amber-100">
              Confirmar mesmo assim em {{ selectedVehicle.apelido }}
            </span>
          </label>
        </section>

        <!-- Seção 3: Revisão Humana -->
        <form class="space-y-4" novalidate @submit.prevent="handleSave">
          <!-- Combustível -->
          <div v-if="!isEditingMarcoInicial" class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="block text-xs font-semibold text-slate-300">
                Combustível *
              </span>
              <span
                v-if="selectedVehicle && !getAcceptedFuelTypes(selectedVehicle).includes('etanol')"
                class="text-[11px] text-slate-400"
              >
                {{ selectedVehicle.apelido }}: só gasolina
              </span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                v-for="option in acceptedFuelOptions"
                :key="option.value"
                type="button"
                class="min-h-12 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition"
                :class="
                  tipoCombustivel === option.value
                    ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                "
                @click="tipoCombustivel = option.value"
              >
                <span class="truncate">{{ option.label }}</span>
                <Check
                  v-if="tipoCombustivel === option.value"
                  class="w-4 h-4 text-cyan-400 shrink-0"
                />
              </button>
            </div>
          </div>

          <!-- Triângulo Drivvo: Preço/L + Total Pago + Litros -->
          <div class="space-y-1.5">
            <div class="grid grid-cols-3 gap-2.5">
              <div class="space-y-1">
                <label for="fuel-preco" class="flex items-center justify-between gap-1 text-xs font-semibold text-slate-300">
                  <span>Preço/L (R$)</span>
                  <span
                    v-if="autoCalculatedField === 'preco_litro'"
                    class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold"
                  >
                    auto
                  </span>
                </label>
                <input
                  id="fuel-preco"
                  v-model="precoLitroStr"
                  type="text"
                  inputmode="decimal"
                  placeholder="8,850"
                  class="w-full min-h-12 px-3 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                  @input="onTriangleInput('preco_litro')"
                />
              </div>

              <div class="space-y-1">
                <label for="fuel-valor" class="flex items-center justify-between gap-1 text-xs font-semibold text-slate-300">
                  <span>Total (R$) *</span>
                  <span
                    v-if="autoCalculatedField === 'valor_pago'"
                    class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold"
                  >
                    auto
                  </span>
                </label>
                <input
                  id="fuel-valor"
                  ref="valorInputRef"
                  v-model="valorPagoStr"
                  type="text"
                  inputmode="decimal"
                  required
                  placeholder="136,42"
                  class="w-full min-h-12 px-3 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                  @input="onTriangleInput('valor_pago')"
                />
              </div>

              <div class="space-y-1">
                <label for="fuel-litros" class="flex items-center justify-between gap-1 text-xs font-semibold text-slate-300">
                  <span>Litros {{ isEditingMarcoInicial ? '' : '*' }}</span>
                  <span
                    v-if="autoCalculatedField === 'litros'"
                    class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold"
                  >
                    auto
                  </span>
                </label>
                <input
                  id="fuel-litros"
                  ref="litrosInputRef"
                  v-model="litrosStr"
                  type="text"
                  inputmode="decimal"
                  :required="!isEditingMarcoInicial"
                  placeholder="15,415"
                  class="w-full min-h-12 px-3 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                  @input="onTriangleInput('litros')"
                />
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-[11px] text-slate-400">
                Preencha 2 campos (ex.: Preço/L + Total) que o 3º calcula sozinho.
              </p>

              <button
                v-if="!precoLitroStr.trim() && lastPriceForFuel !== null"
                type="button"
                class="min-h-10 px-2.5 rounded-lg bg-slate-900 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold hover:bg-slate-800 tabular-nums"
                @click="applyLastPrice"
              >
                Usar último preço: R$ {{ lastPriceForFuel.toFixed(3).replace('.', ',') }}/L
              </button>
            </div>
          </div>

          <div
            v-if="validation.priceMismatch && validation.expectedValorPago !== null"
            class="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2"
          >
            <span>
              Litros × Preço = <strong class="tabular-nums">R$ {{ validation.expectedValorPago.toFixed(2).replace('.', ',') }}</strong> (diferença &gt; R$ 0,10).
            </span>
            <button
              type="button"
              class="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px] shrink-0"
              @click="valorPagoStr = formatNumberPtBr(validation.expectedValorPago, 2)"
            >
              Usar cálculo
            </button>
          </div>

          <!-- Como foi o abastecimento: Completou o tanque? -->
          <div v-if="!isEditingMarcoInicial" class="space-y-1.5">
            <span class="block text-xs font-semibold text-slate-300">
              Completou o tanque?
            </span>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                class="min-h-14 px-3 py-2 rounded-xl border text-left transition"
                :class="
                  tanqueCheio
                    ? 'bg-cyan-500/15 border-cyan-400 text-slate-50'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                "
                @click="tanqueCheio = true"
              >
                <span class="block text-xs font-extrabold" :class="tanqueCheio ? 'text-cyan-300' : 'text-slate-200'">
                  Completou o tanque
                </span>
                <span class="block text-[11px] text-slate-400 leading-tight mt-0.5">
                  Encheu até a trava · calcula média agora
                </span>
              </button>

              <button
                type="button"
                class="min-h-14 px-3 py-2 rounded-xl border text-left transition"
                :class="
                  !tanqueCheio
                    ? 'bg-amber-500/15 border-amber-400 text-slate-50'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                "
                @click="tanqueCheio = false"
              >
                <span class="block text-xs font-extrabold" :class="!tanqueCheio ? 'text-amber-300' : 'text-slate-200'">
                  Abastecimento parcial
                </span>
                <span class="block text-[11px] text-slate-400 leading-tight mt-0.5">
                  Não encheu · consolida no próximo cheio
                </span>
              </button>
            </div>

            <!-- Sugestão inteligente de 1 toque (não sobrescreve sozinho) -->
            <div
              v-if="tankFillSuggestion && tankFillSuggestion.suggestedTanqueCheio !== tanqueCheio && !tankSuggestionDismissed"
              class="rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              :class="
                tankFillSuggestion.suggestedTanqueCheio
                  ? 'bg-cyan-500/10 border-cyan-400/50 text-cyan-100'
                  : 'bg-amber-500/15 border-amber-400/50 text-amber-100'
              "
            >
              <div class="min-w-0 flex-1 space-y-0.5">
                <p class="font-extrabold flex items-center gap-1.5">
                  <Sparkles class="w-3.5 h-3.5 shrink-0" :class="tankFillSuggestion.suggestedTanqueCheio ? 'text-cyan-300' : 'text-amber-300'" />
                  <span>
                    {{
                      tankFillSuggestion.suggestedTanqueCheio
                        ? 'Parece tanque cheio'
                        : 'Parece abastecimento parcial'
                    }}
                  </span>
                </p>
                <p class="text-[11px] opacity-90 leading-snug">
                  {{ tankFillSuggestion.reason }}
                </p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  class="min-h-9 px-3 rounded-lg font-extrabold text-[11px] text-slate-950 transition"
                  :class="
                    tankFillSuggestion.suggestedTanqueCheio
                      ? 'bg-cyan-400 hover:bg-cyan-300'
                      : 'bg-amber-400 hover:bg-amber-300'
                  "
                  @click="applyTankFillSuggestion"
                >
                  {{ tankFillSuggestion.suggestedTanqueCheio ? 'Marcar como Tanque Cheio' : 'Marcar como Parcial' }}
                </button>
                <button
                  type="button"
                  class="min-h-9 px-2 rounded-lg bg-slate-950/70 border border-slate-700 text-[11px] font-semibold text-slate-300"
                  @click="tankSuggestionDismissed = true"
                >
                  Manter
                </button>
              </div>
            </div>
          </div>

          <!-- Data e Hora acima do Odômetro (facilita abastecimentos tardios) -->
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label for="fuel-data" class="block text-xs font-semibold text-slate-300">
                Data
              </label>
              <input
                id="fuel-data"
                ref="dateInputRef"
                v-model="dataStr"
                type="date"
                class="w-full min-h-12 px-3 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 focus:outline-none focus:border-cyan-400 tabular-nums"
                @input="dateEditedManually = true"
              />
            </div>

            <div class="space-y-1">
              <label for="fuel-hora" class="block text-xs font-semibold text-slate-300">
                Hora
              </label>
              <input
                id="fuel-hora"
                v-model="horaStr"
                type="time"
                class="w-full min-h-12 px-3 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 focus:outline-none focus:border-cyan-400 tabular-nums"
                @input="dateEditedManually = true"
              />
            </div>
          </div>

          <!-- Odômetro (km) com validação inline + atalho opcional pelo Trip -->
          <div class="space-y-2">
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <label for="fuel-odo" class="block text-xs font-semibold text-slate-300">
                  Odômetro (km) {{ faltaPainel ? '' : '*' }}
                </label>
                <div class="flex items-center gap-2">
                  <button
                    v-if="odoBounds.prevOdoKm !== null && !faltaPainel"
                    type="button"
                    class="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 underline"
                    @click="showTripHelper = !showTripHelper"
                  >
                    {{ showTripHelper ? 'Fechar Trip' : '+ Calcular pelo Trip' }}
                  </button>
                  <span
                    v-if="odoBounds.prevOdoKm !== null && odoBounds.nextOdoKm !== null"
                    class="text-[11px] text-slate-400 tabular-nums"
                  >
                    {{ odoBounds.prevOdoKm.toLocaleString('pt-BR') }} – {{ odoBounds.nextOdoKm.toLocaleString('pt-BR') }} km
                  </span>
                  <span
                    v-else-if="odoBounds.prevOdoKm !== null"
                    class="text-[11px] text-slate-400 tabular-nums"
                  >
                    Ant.: {{ odoBounds.prevOdoKm.toLocaleString('pt-BR') }} km
                  </span>
                </div>
              </div>

              <!-- Atalho recolhido: calcular ODO somando km rodados (Trip) -->
              <div
                v-if="showTripHelper && odoBounds.prevOdoKm !== null && !faltaPainel"
                class="rounded-xl bg-slate-900 border border-cyan-500/40 p-2.5 space-y-1.5"
              >
                <div class="flex items-center justify-between gap-2">
                  <label for="fuel-trip-km" class="text-[11px] font-bold text-cyan-300">
                    Km rodados (Trip)
                  </label>
                  <span class="text-[11px] text-slate-400 tabular-nums">
                    Soma automática sobre {{ odoBounds.prevOdoKm.toLocaleString('pt-BR') }} km
                  </span>
                </div>
                <input
                  id="fuel-trip-km"
                  v-model="tripKmStr"
                  type="text"
                  inputmode="decimal"
                  placeholder="Ex.: 244"
                  class="w-full min-h-10 px-3 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                  @input="onTripInput"
                />
              </div>

              <input
                id="fuel-odo"
                ref="odoInputRef"
                v-model="odoKmStr"
                type="text"
                inputmode="numeric"
                :disabled="faltaPainel"
                :required="!faltaPainel"
                :placeholder="odoBounds.prevOdoKm !== null ? `Mínimo: ${odoBounds.prevOdoKm}` : 'Ex.: 1750'"
                class="w-full min-h-12 px-3.5 rounded-xl bg-slate-900 border text-base text-slate-50 placeholder:text-slate-500 focus:outline-none tabular-nums disabled:opacity-45"
                :class="
                  validation.odoError && (odoKmStr.trim() || attemptedSubmit)
                    ? 'border-red-500 focus:border-red-400'
                    : validation.odoEqualWarning
                      ? 'border-amber-400 focus:border-amber-300'
                      : 'border-slate-700 focus:border-cyan-400'
                "
              />

              <div v-if="validation.odoError && (odoKmStr.trim() || attemptedSubmit)" class="space-y-1">
                <p class="text-xs font-semibold text-red-300">
                  {{ validation.odoError }}
                </p>
                <button
                  v-if="!faltaPainel && !odoKmStr.trim()"
                  type="button"
                  class="min-h-10 px-3 rounded-lg bg-amber-400/15 border border-amber-400/60 text-amber-200 text-xs font-bold"
                  @click="markFaltaPainelQuick"
                >
                  Sem odômetro agora? Marcar Falta Painel
                </button>
                <button
                  v-if="validation.isLateEntryOdoHint"
                  type="button"
                  class="text-[11px] font-semibold text-cyan-300 underline text-left"
                  @click="focusDateField"
                >
                  Lançamento antigo? Ajuste a Data/Hora acima para encaixar na ordem correta.
                </button>
              </div>
              <p
                v-else-if="validation.odoEqualWarning"
                class="text-xs font-semibold text-amber-300"
              >
                {{ validation.odoEqualWarning }}
              </p>
              <p
                v-else-if="previewEstimate.distanciaKm !== null && previewEstimate.distanciaKm > 0"
                class="text-xs font-semibold text-emerald-300 tabular-nums"
              >
                +{{ previewEstimate.distanciaKm.toLocaleString('pt-BR') }} km rodados desde o último marco
              </p>
            </div>

            <label
              v-if="!isEditingMarcoInicial"
              class="flex items-center gap-2.5 min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer"
            >
              <input
                v-model="faltaPainel"
                type="checkbox"
                class="w-5 h-5 accent-amber-400 rounded"
              />
              <span class="text-xs font-bold text-amber-300">
                ⚠️ Sem foto / sem odômetro (Falta Painel — preencher depois)
              </span>
            </label>
          </div>

          <!-- Posto + chips rápidos -->
          <div class="space-y-1.5">
            <label for="fuel-posto" class="block text-xs font-semibold text-slate-300">
              Posto
            </label>
            <input
              id="fuel-posto"
              v-model="postoNome"
              type="text"
              placeholder="Ex.: Posto Tereré"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <div v-if="recentStations.length > 0" class="flex flex-wrap gap-1.5 pt-0.5">
              <button
                v-for="station in recentStations"
                :key="station"
                type="button"
                class="min-h-10 px-3 rounded-lg border text-xs font-semibold transition"
                :class="
                  postoNome.trim().toLowerCase() === station.toLowerCase()
                    ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                "
                @click="postoNome = station"
              >
                {{ station }}
              </button>
            </div>
          </div>

          <!-- Dados do painel (Pneus, Bateria, AVG Painel) -->
          <div v-if="!isEditingMarcoInicial" class="rounded-2xl bg-slate-900/70 border border-slate-800 p-3.5 space-y-3">
            <button
              type="button"
              class="w-full flex items-center justify-between gap-2 text-left"
              @click="showTelemetryFields = !showTelemetryFields"
            >
              <div>
                <span class="block text-xs font-bold text-slate-200">
                  Dados do painel (opcional)
                </span>
                <span class="block text-[11px] text-slate-400">
                  Pneus (psi), bateria (V) e média AVG do painel
                </span>
              </div>
              <span class="text-xs font-bold text-cyan-300">
                {{ showTelemetryFields ? 'Recolher' : 'Preencher' }}
              </span>
            </button>

            <div v-if="showTelemetryFields" class="grid grid-cols-2 gap-2.5 pt-1">
              <div class="space-y-1">
                <label for="fuel-psi-front" class="block text-[11px] font-semibold text-slate-300">
                  Pneu diant. (psi)
                </label>
                <input
                  id="fuel-psi-front"
                  v-model="pressaoDianteiroStr"
                  type="text"
                  inputmode="decimal"
                  placeholder="32"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
              </div>

              <div class="space-y-1">
                <label for="fuel-psi-rear" class="block text-[11px] font-semibold text-slate-300">
                  Pneu tras. (psi)
                </label>
                <input
                  id="fuel-psi-rear"
                  v-model="pressaoTraseiroStr"
                  type="text"
                  inputmode="decimal"
                  placeholder="37"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
              </div>

              <div class="space-y-1">
                <label for="fuel-battery" class="block text-[11px] font-semibold text-slate-300">
                  Bateria (V)
                </label>
                <input
                  id="fuel-battery"
                  v-model="bateriaVoltsStr"
                  type="text"
                  inputmode="decimal"
                  placeholder="13,7"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
              </div>

              <div class="space-y-1">
                <label for="fuel-avg-painel" class="block text-[11px] font-semibold text-slate-300">
                  AVG Painel
                </label>
                <input
                  id="fuel-avg-painel"
                  v-model="avgPainelStr"
                  type="text"
                  placeholder="5,9 L/100km"
                  class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div v-if="!isEditingMarcoInicial && (vehicleTrips.length > 0 || selectedViagemId)" class="space-y-1">
            <label for="fuel-viagem" class="block text-xs font-semibold text-slate-300">
              Viagem vinculada (opcional)
            </label>
            <select
              id="fuel-viagem"
              v-model="selectedViagemId"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-50 focus:outline-none focus:border-cyan-400"
            >
              <option value="">Nenhuma viagem (uso urbano/rotina)</option>
              <option v-for="t in vehicleTrips" :key="t.id" :value="t.id">
                {{ t.titulo }}{{ t.status === 'em_andamento' ? ' (Em andamento)' : t.status === 'planejada' ? ' (Planejada)' : '' }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label for="fuel-obs" class="block text-xs font-semibold text-slate-300">
              Observações
            </label>
            <input
              id="fuel-obs"
              v-model="observacoes"
              type="text"
              placeholder="Ex.: Viagem, pós-revisão, chuva..."
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <!-- Avisos inteligentes (não bloqueantes) -->
          <div
            v-if="smartWarnings.length > 0"
            class="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 space-y-1 text-xs text-amber-200"
          >
            <p v-for="warn in smartWarnings" :key="warn" class="flex items-start gap-1.5">
              <AlertTriangle class="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
              <span>{{ warn }}</span>
            </p>
          </div>

          <!-- Erros gerais (quando falta litros ou valor) -->
          <div
            v-if="validation.errors.length > 0 && (attemptedSubmit || litrosStr || valorPagoStr || odoKmStr)"
            class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 space-y-1 text-xs text-red-200"
          >
            <p v-for="err in validation.errors" :key="err">
              • {{ err }}
            </p>
          </div>

          <div
            v-if="submitError"
            class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200"
            role="alert"
          >
            {{ submitError }}
          </div>

          <!-- Barrinha de Prévia Instantânea acima do botão Salvar -->
          <div
            v-if="previewEstimate.distanciaKm !== null && previewEstimate.distanciaKm > 0"
            class="rounded-xl px-3.5 py-2.5 border text-xs font-bold space-y-1 tabular-nums"
            :class="
              validation.unrealisticConsumptionWarning
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                : 'bg-slate-900 border-cyan-500/40 text-cyan-200'
            "
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span>Prévia do trecho:</span>
              <span class="flex items-center gap-2">
                <span>+{{ previewEstimate.distanciaKm.toLocaleString('pt-BR') }} km</span>
                <template v-if="previewEstimate.kmPorLitro !== null">
                  <span>·</span>
                  <span class="text-emerald-300">{{ previewEstimate.kmPorLitro.toFixed(2).replace('.', ',') }} km/L</span>
                </template>
                <template v-if="previewEstimate.custoPorKm !== null">
                  <span>·</span>
                  <span class="text-amber-300">R$ {{ previewEstimate.custoPorKm.toFixed(2).replace('.', ',') }}/km</span>
                </template>
                <span v-if="previewEstimate.consolidouRegistros" class="text-[10px] uppercase text-emerald-300">
                  (consolidado)
                </span>
              </span>
            </div>
            <p
              v-if="previewEstimate.nextSegmentDistanceKm !== null"
              class="text-[11px] font-semibold text-slate-300"
            >
              Próximo trecho recalculado: +{{ previewEstimate.nextSegmentDistanceKm.toLocaleString('pt-BR') }} km
              <template v-if="previewEstimate.nextSegmentKmPorLitro !== null">
                · {{ previewEstimate.nextSegmentKmPorLitro.toFixed(2).replace('.', ',') }} km/L
              </template>
            </p>
          </div>

          <button
            type="submit"
            :disabled="saving || deleting"
            class="w-full min-h-14 px-4 rounded-2xl active:scale-[0.99] font-extrabold text-base flex items-center justify-center gap-2 transition disabled:opacity-45"
            :class="canSubmit ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950' : 'bg-cyan-400/60 text-slate-950'"
          >
            <LoaderCircle v-if="saving" class="w-5 h-5 animate-spin" />
            <span>
              {{
                saving
                  ? 'Salvando...'
                  : isEditing
                    ? 'Salvar Alterações'
                    : isOnline
                      ? 'Salvar Abastecimento'
                      : 'Salvar na Fila Offline'
              }}
            </span>
          </button>

          <!-- Exclusão em 2 etapas no modo edição -->
          <div v-if="isEditing" class="pt-2 border-t border-slate-800">
            <button
              v-if="!confirmDelete"
              type="button"
              class="w-full min-h-12 px-4 rounded-xl bg-slate-900 border border-red-500/30 hover:border-red-500/60 text-red-300 text-xs font-bold flex items-center justify-center gap-2 transition"
              @click="confirmDelete = true"
            >
              <Trash2 class="w-4 h-4" />
              Excluir este abastecimento
            </button>

            <div v-else class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2.5">
              <p class="text-xs font-semibold text-red-200 text-center">
                Tem certeza? Isso remove o registro e recalcula o histórico.
              </p>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  :disabled="deleting"
                  class="min-h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold"
                  @click="confirmDelete = false"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  :disabled="deleting"
                  class="min-h-12 rounded-xl bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  @click="handleDelete"
                >
                  <LoaderCircle v-if="deleting" class="w-4 h-4 animate-spin" />
                  {{ deleting ? 'Excluindo...' : 'Confirmar exclusão' }}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
