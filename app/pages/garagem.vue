<script setup lang="ts">
import {
  AlertTriangle,
  Bike,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Pencil,
  Plus,
  Star,
  Trash2,
  Wrench,
  X,
} from 'lucide-vue-next'
import MaintenancePanel from '~/components/garage/MaintenancePanel.vue'
import type { Vehicle } from '~/composables/useActiveVehicle'
import {
  DEFAULT_GASOLINE_FUELS,
  FLEX_FUELS,
  FUEL_TYPE_OPTIONS,
  getAcceptedFuelTypes,
  type FuelType,
} from '~/utils/fuelCalculations'
import {
  computeCurrentVehicleOdometer,
  evaluateAllMaintenancePlans,
} from '~/utils/maintenanceCalculations'
import { evaluateAllVehicleRoutines } from '~/utils/routineAlerts'
import {
  buildUnifiedGarageAlerts,
  evaluateVehicleComponent,
  evaluateVehicleDocument,
} from '~/utils/vehicleLifecycle'

const {
  vehicles,
  activeVehicle,
  loading,
  initialized,
  error: vehicleError,
  selectVehicle,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  setDefaultVehicle,
} = useActiveVehicle()

const route = useRoute()
const router = useRouter()
const { isOnline } = useNetworkStatus()
const { combinedEntries } = useFuelStats()
const { plans: maintPlans, maintenances, fetchMaintenance } = useMaintenance()
const {
  components: vehicleComponents,
  documents: vehicleDocuments,
  fetchLifecycle,
} = useVehicleLifecycle()
const { routines: vehicleRoutines, fetchRoutines } = useVehicleRoutines()

const activeGarageTab = ref<'veiculos' | 'manutencao'>(
  route.query.tab === 'manutencao' ? 'manutencao' : 'veiculos',
)

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'manutencao') {
      activeGarageTab.value = 'manutencao'
    } else if (tab === 'veiculos') {
      activeGarageTab.value = 'veiculos'
    }
  },
)

function setGarageTab(tab: 'veiculos' | 'manutencao') {
  activeGarageTab.value = tab
  const nextQuery = { ...route.query }
  if (tab === 'manutencao') {
    nextQuery.tab = 'manutencao'
  } else {
    delete nextQuery.tab
  }
  void router.replace({ query: nextQuery })
}

watch(
  () => activeVehicle.value?.id,
  (vid) => {
    if (vid) {
      void fetchMaintenance(vid)
      void fetchLifecycle(vid)
      void fetchRoutines(vid)
    }
  },
  { immediate: true },
)

const activeAlertCount = computed(() => {
  const vehicle = activeVehicle.value
  if (!vehicle) {
    return 0
  }
  const odo = computeCurrentVehicleOdometer(
    combinedEntries.value.filter((e) => e.veiculo_id === vehicle.id).map((e) => e.odo_km),
    [
      ...maintenances.value.map((m) => m.odo_km),
      ...vehicleComponents.value.flatMap((c) => [c.odo_instalacao, c.odo_remocao]),
    ],
  )
  const evaluatedPlans = evaluateAllMaintenancePlans(
    maintPlans.value,
    vehicle,
    maintenances.value,
    odo,
  )
  const evaluatedComps = vehicleComponents.value
    .filter((c) => c.status === 'ativo')
    .map((c) => evaluateVehicleComponent(c, vehicle, odo))
  const evaluatedDocs = vehicleDocuments.value.map((d) => evaluateVehicleDocument(d))
  const evaluatedRoutines = evaluateAllVehicleRoutines(vehicleRoutines.value)
  const unified = buildUnifiedGarageAlerts(
    evaluatedPlans,
    evaluatedComps,
    evaluatedDocs,
    evaluatedRoutines,
  )
  return unified.filter((a) => a.status === 'vencido' || a.status === 'atencao').length
})

const showForm = ref(false)
const editingVehicleId = ref<string | null>(null)
const saving = ref(false)
const settingDefaultId = ref<string | null>(null)
const confirmDeleteId = ref<string | null>(null)
const deletingId = ref<string | null>(null)
const formError = ref<string | null>(null)
const formSuccess = ref<string | null>(null)

const tipo = ref<'moto' | 'carro'>('moto')
const apelido = ref('')
const marca = ref('')
const modelo = ref('')
const ano = ref('')
const placa = ref('')
const capacidadeTanque = ref('')
const reservaLitros = ref('')
const pressaoDianteiro = ref('')
const pressaoTraseiro = ref('')
const dataEntrega = ref('')
const dataEmissaoNf = ref('')
const combustiveisAceitos = ref<FuelType[]>([...DEFAULT_GASOLINE_FUELS])
const modoUsoSevero = ref(false)
const isDefault = ref(false)

const isEditing = computed(() => editingVehicleId.value !== null)

watch(
  [() => initialized.value, () => vehicles.value.length],
  ([isInit, len]) => {
    if (isInit && len === 0 && !isEditing.value) {
      showForm.value = true
      isDefault.value = true
    }
  },
  { immediate: true },
)

function parseDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.')
  if (!cleaned) {
    return null
  }
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : null
}

function parseIntOptional(raw: string): number | null {
  const cleaned = raw.trim()
  if (!cleaned) {
    return null
  }
  const num = Number.parseInt(cleaned, 10)
  return Number.isFinite(num) ? num : null
}

function formatPtBr(value: number | null, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return ''
  }
  return Number(value).toFixed(decimals).replace('.', ',')
}

function resetForm() {
  editingVehicleId.value = null
  tipo.value = 'moto'
  apelido.value = ''
  marca.value = ''
  modelo.value = ''
  ano.value = ''
  placa.value = ''
  capacidadeTanque.value = ''
  reservaLitros.value = ''
  pressaoDianteiro.value = ''
  pressaoTraseiro.value = ''
  dataEntrega.value = ''
  dataEmissaoNf.value = ''
  combustiveisAceitos.value = [...DEFAULT_GASOLINE_FUELS]
  modoUsoSevero.value = false
  isDefault.value = false
  formError.value = null
}

function applyFuelPreset(preset: 'gasolina' | 'flex') {
  combustiveisAceitos.value = preset === 'flex' ? [...FLEX_FUELS] : [...DEFAULT_GASOLINE_FUELS]
}

function toggleFuelType(fuel: FuelType) {
  const exists = combustiveisAceitos.value.includes(fuel)
  if (exists) {
    if (combustiveisAceitos.value.length <= 1) {
      return
    }
    combustiveisAceitos.value = combustiveisAceitos.value.filter((item) => item !== fuel)
  } else {
    combustiveisAceitos.value = [...combustiveisAceitos.value, fuel]
  }
}

function openCreateForm() {
  if (showForm.value && !isEditing.value) {
    showForm.value = false
    return
  }
  resetForm()
  formSuccess.value = null
  showForm.value = true
}

type GaragemVehicleItem = Omit<Vehicle, 'combustiveis_aceitos'> & {
  readonly combustiveis_aceitos: readonly string[]
}

function startEditVehicle(vehicle: GaragemVehicleItem) {
  formError.value = null
  formSuccess.value = null
  confirmDeleteId.value = null
  editingVehicleId.value = vehicle.id
  tipo.value = vehicle.tipo === 'carro' ? 'carro' : 'moto'
  apelido.value = vehicle.apelido
  marca.value = vehicle.marca
  modelo.value = vehicle.modelo
  ano.value = vehicle.ano !== null ? String(vehicle.ano) : ''
  placa.value = vehicle.placa ?? ''
  capacidadeTanque.value = formatPtBr(vehicle.capacidade_tanque_litros, 1)
  reservaLitros.value = vehicle.reserva_litros !== null ? formatPtBr(vehicle.reserva_litros, 1) : ''
  pressaoDianteiro.value =
    vehicle.pressao_dianteiro_psi !== null ? formatPtBr(vehicle.pressao_dianteiro_psi, 1) : ''
  pressaoTraseiro.value =
    vehicle.pressao_traseiro_psi !== null ? formatPtBr(vehicle.pressao_traseiro_psi, 1) : ''
  dataEntrega.value = vehicle.data_entrega ? vehicle.data_entrega.slice(0, 10) : ''
  dataEmissaoNf.value = vehicle.data_emissao_nf ? vehicle.data_emissao_nf.slice(0, 10) : ''
  combustiveisAceitos.value = getAcceptedFuelTypes(vehicle)
  modoUsoSevero.value = vehicle.modo_uso_severo
  isDefault.value = vehicle.is_default
  showForm.value = true

  if (import.meta.client) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

function cancelForm() {
  resetForm()
  showForm.value = false
}

async function handleSubmitVehicle() {
  formError.value = null
  formSuccess.value = null

  const tank = parseDecimal(capacidadeTanque.value)
  if (!apelido.value.trim() || !marca.value.trim() || !modelo.value.trim()) {
    formError.value = 'Preencha Apelido, Marca e Modelo.'
    return
  }
  if (tank === null || tank <= 0) {
    formError.value = 'Informe uma capacidade de tanque válida em litros.'
    return
  }

  const payload = {
    tipo: tipo.value,
    apelido: apelido.value.trim(),
    marca: marca.value.trim(),
    modelo: modelo.value.trim(),
    ano: parseIntOptional(ano.value),
    placa: placa.value.trim() ? placa.value.trim().toUpperCase() : null,
    capacidade_tanque_litros: tank,
    reserva_litros: parseDecimal(reservaLitros.value),
    pressao_dianteiro_psi: parseDecimal(pressaoDianteiro.value),
    pressao_traseiro_psi: parseDecimal(pressaoTraseiro.value),
    data_entrega: dataEntrega.value.trim() || null,
    data_emissao_nf: dataEmissaoNf.value.trim() || null,
    combustiveis_aceitos: combustiveisAceitos.value,
    modo_uso_severo: modoUsoSevero.value,
    is_default: isDefault.value,
  }

  saving.value = true
  try {
    if (editingVehicleId.value) {
      const updated = await updateVehicle(editingVehicleId.value, payload)
      formSuccess.value = `${updated.apelido} atualizado com sucesso.`
    } else {
      const created = await createVehicle(payload)
      formSuccess.value = `${created.apelido} cadastrado e selecionado como veículo ativo.`
    }
    resetForm()
    showForm.value = false
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'Erro ao salvar veículo.'
  } finally {
    saving.value = false
  }
}

async function handleSetDefault(id: string) {
  settingDefaultId.value = id
  formError.value = null
  try {
    await setDefaultVehicle(id)
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'Não foi possível definir veículo padrão.'
  } finally {
    settingDefaultId.value = null
  }
}

function openMaintenanceForVehicle(vehicleId: string) {
  selectVehicle(vehicleId)
  setGarageTab('manutencao')
}

async function handleDeleteVehicle(vehicle: GaragemVehicleItem) {
  deletingId.value = vehicle.id
  formError.value = null
  formSuccess.value = null
  try {
    await deleteVehicle(vehicle.id)
    if (editingVehicleId.value === vehicle.id) {
      cancelForm()
    }
    confirmDeleteId.value = null
    formSuccess.value = `${vehicle.apelido} removido da Garagem.`
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'Erro ao excluir veículo.'
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-extrabold text-slate-50">
          Garagem
        </h1>
        <p class="text-xs text-slate-400">
          Gerencie suas motos e carros para troca rápida no posto
        </p>
      </div>

      <button
        v-if="activeGarageTab === 'veiculos'"
        type="button"
        class="min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-sm font-bold text-cyan-400 flex items-center gap-1.5 shrink-0"
        @click="openCreateForm"
      >
        <Plus class="w-4 h-4" />
        Novo
        <component :is="showForm && !isEditing ? ChevronUp : ChevronDown" class="w-4 h-4 text-slate-400" />
      </button>
    </div>

    <!-- Abas principais da Garagem: Meus Veículos | Manutenção & Garantia -->
    <div
      v-if="activeVehicle"
      class="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-900 border border-slate-800 lg:max-w-md"
    >
      <button
        type="button"
        class="min-h-11 rounded-xl text-xs font-bold transition"
        :class="
          activeGarageTab === 'veiculos'
            ? 'bg-cyan-400 text-slate-950 font-extrabold'
            : 'text-slate-300'
        "
        @click="setGarageTab('veiculos')"
      >
        Meus Veículos ({{ vehicles.length }})
      </button>
      <button
        type="button"
        class="min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
        :class="
          activeGarageTab === 'manutencao'
            ? 'bg-cyan-400 text-slate-950 font-extrabold'
            : 'text-slate-300'
        "
        @click="setGarageTab('manutencao')"
      >
        <Wrench class="w-3.5 h-3.5" />
        <span>Manutenção</span>
        <span
          v-if="activeAlertCount > 0"
          class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none"
          :class="
            activeGarageTab === 'manutencao'
              ? 'bg-slate-950 text-amber-300'
              : 'bg-amber-400 text-slate-950'
          "
        >
          {{ activeAlertCount }}
        </span>
      </button>
    </div>

    <!-- Aba Manutenção & Garantia -->
    <MaintenancePanel
      v-if="activeVehicle && activeGarageTab === 'manutencao'"
      :vehicle="activeVehicle"
      :is-online="isOnline"
    />

    <template v-else>

    <div
      v-if="formSuccess"
      class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-sm text-emerald-200"
    >
      {{ formSuccess }}
    </div>

    <div
      v-if="vehicleError"
      class="rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm text-red-200"
    >
      {{ vehicleError }}
    </div>

    <!-- Formulário de cadastro / edição -->
    <section
      v-if="showForm"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4 lg:max-w-3xl"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base font-bold text-slate-100">
          {{ isEditing ? 'Editar Veículo' : 'Adicionar Veículo' }}
        </h2>
        <button
          v-if="isEditing"
          type="button"
          class="min-h-10 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1"
          @click="cancelForm"
        >
          <X class="w-3.5 h-3.5" />
          Cancelar
        </button>
      </div>

      <form class="space-y-3.5" @submit.prevent="handleSubmitVehicle">
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="min-h-12 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition"
            :class="
              tipo === 'moto'
                ? 'bg-cyan-500/15 border-cyan-400 text-cyan-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            "
            @click="tipo = 'moto'"
          >
            <Bike class="w-4 h-4" />
            Moto
          </button>
          <button
            type="button"
            class="min-h-12 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition"
            :class="
              tipo === 'carro'
                ? 'bg-cyan-500/15 border-cyan-400 text-cyan-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            "
            @click="tipo = 'carro'"
          >
            <Car class="w-4 h-4" />
            Carro
          </button>
        </div>

        <div class="space-y-1">
          <label for="v-apelido" class="block text-xs font-semibold text-slate-300">
            Apelido *
          </label>
          <input
            id="v-apelido"
            v-model="apelido"
            type="text"
            required
            placeholder="Ex.: IBEX 700"
            class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="v-marca" class="block text-xs font-semibold text-slate-300">
              Marca *
            </label>
            <input
              id="v-marca"
              v-model="marca"
              type="text"
              required
              placeholder="Ex.: CFMOTO"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div class="space-y-1">
            <label for="v-modelo" class="block text-xs font-semibold text-slate-300">
              Modelo *
            </label>
            <input
              id="v-modelo"
              v-model="modelo"
              type="text"
              required
              placeholder="Ex.: 700MT ADV"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="v-ano" class="block text-xs font-semibold text-slate-300">
              Ano
            </label>
            <input
              id="v-ano"
              v-model="ano"
              type="text"
              inputmode="numeric"
              placeholder="2026"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
            />
          </div>
          <div class="space-y-1">
            <label for="v-placa" class="block text-xs font-semibold text-slate-300">
              Placa
            </label>
            <input
              id="v-placa"
              v-model="placa"
              type="text"
              placeholder="ABC1D23"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 uppercase focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="v-tanque" class="block text-xs font-semibold text-slate-300">
              Tanque (L) *
            </label>
            <input
              id="v-tanque"
              v-model="capacidadeTanque"
              type="text"
              inputmode="decimal"
              required
              placeholder="20,0"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
            />
          </div>
          <div class="space-y-1">
            <label for="v-reserva" class="block text-xs font-semibold text-slate-300">
              Reserva (L)
            </label>
            <input
              id="v-reserva"
              v-model="reservaLitros"
              type="text"
              inputmode="decimal"
              placeholder="3,2"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="v-psi-d" class="block text-xs font-semibold text-slate-300">
              Pressão diant. (psi)
            </label>
            <input
              id="v-psi-d"
              v-model="pressaoDianteiro"
              type="text"
              inputmode="decimal"
              placeholder="32,6"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
            />
          </div>
          <div class="space-y-1">
            <label for="v-psi-t" class="block text-xs font-semibold text-slate-300">
              Pressão tras. (psi)
            </label>
            <input
              id="v-psi-t"
              v-model="pressaoTraseiro"
              type="text"
              inputmode="decimal"
              placeholder="36,2"
              class="w-full min-h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-base text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="v-entrega" class="block text-xs font-semibold text-slate-300">
              Data entrega (garantia)
            </label>
            <input
              id="v-entrega"
              v-model="dataEntrega"
              type="date"
              class="w-full min-h-12 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div class="space-y-1">
            <label for="v-nf" class="block text-xs font-semibold text-slate-300">
              Data emissão NF
            </label>
            <input
              id="v-nf"
              v-model="dataEmissaoNf"
              type="date"
              class="w-full min-h-12 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <label class="flex items-center gap-3 min-h-12 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="modoUsoSevero"
            type="checkbox"
            class="w-5 h-5 accent-amber-400 rounded"
          />
          <span class="text-sm font-medium text-slate-200">
            Modo uso severo (trilha, poeira, serra)
          </span>
        </label>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="block text-xs font-semibold text-slate-300">
              Combustíveis aceitos *
            </span>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                class="min-h-8 px-2.5 rounded-lg border text-[11px] font-bold transition"
                :class="
                  !combustiveisAceitos.includes('etanol')
                    ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                "
                @click="applyFuelPreset('gasolina')"
              >
                Só Gasolina
              </button>
              <button
                type="button"
                class="min-h-8 px-2.5 rounded-lg border text-[11px] font-bold transition"
                :class="
                  combustiveisAceitos.includes('etanol')
                    ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                "
                @click="applyFuelPreset('flex')"
              >
                Flex
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <button
              v-for="opt in FUEL_TYPE_OPTIONS"
              :key="opt.value"
              type="button"
              class="min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition"
              :class="
                combustiveisAceitos.includes(opt.value)
                  ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              "
              @click="toggleFuelType(opt.value)"
            >
              <span class="truncate">{{ opt.label }}</span>
              <Check v-if="combustiveisAceitos.includes(opt.value)" class="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            </button>
          </div>
        </div>

        <label class="flex items-center gap-3 min-h-12 px-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            v-model="isDefault"
            type="checkbox"
            class="w-5 h-5 accent-cyan-400 rounded"
          />
          <span class="text-sm font-medium text-slate-200">
            Definir como veículo padrão ao abrir o app
          </span>
        </label>

        <div
          v-if="formError"
          class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-3 text-sm text-red-200"
          role="alert"
        >
          {{ formError }}
        </div>

        <button
          type="submit"
          :disabled="saving"
          class="w-full min-h-13 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.99] text-slate-950 font-extrabold text-base transition disabled:opacity-50"
        >
          {{
            saving
              ? 'Salvando...'
              : isEditing
                ? 'Salvar Alterações'
                : 'Salvar Veículo'
          }}
        </button>
      </form>
    </section>

    <!-- Lista de veículos -->
    <section class="space-y-2.5">
      <h2 class="text-sm font-bold uppercase tracking-wider text-slate-300 px-1">
        Meus Veículos ({{ vehicles.length }})
      </h2>

      <div v-if="!initialized || (loading && vehicles.length === 0)" class="space-y-2">
        <div class="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      </div>

      <div
        v-else-if="vehicles.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-sm text-slate-300"
      >
        Nenhum veículo cadastrado ainda. Use o formulário acima para adicionar o primeiro.
      </div>

      <ul v-else class="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
        <li
          v-for="vehicle in vehicles"
          :key="vehicle.id"
          class="rounded-2xl bg-slate-900 border p-4 space-y-3 transition"
          :class="activeVehicle?.id === vehicle.id ? 'border-cyan-400/70' : 'border-slate-800'"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
                <component
                  :is="vehicle.tipo === 'carro' ? Car : Bike"
                  class="w-5 h-5"
                  :class="activeVehicle?.id === vehicle.id ? 'text-cyan-400' : 'text-slate-400'"
                />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <h3 class="font-bold text-base text-slate-50 truncate">
                    {{ vehicle.apelido }}
                  </h3>
                  <span
                    v-if="vehicle.is_default"
                    class="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold"
                  >
                    Padrão
                  </span>
                  <span
                    v-if="activeVehicle?.id === vehicle.id"
                    class="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold"
                  >
                    Ativo
                  </span>
                  <span
                    v-if="getAcceptedFuelTypes(vehicle).includes('etanol')"
                    class="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold"
                  >
                    Flex
                  </span>
                  <span
                    v-else
                    class="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold"
                  >
                    Só Gasolina
                  </span>
                  <span
                    v-if="vehicle.modo_uso_severo"
                    class="px-2 py-0.5 rounded-md bg-slate-800 border border-amber-500/40 text-amber-200 text-[11px] font-semibold"
                  >
                    Uso Severo
                  </span>
                </div>
                <p class="text-xs text-slate-400 truncate">
                  {{ vehicle.marca }} {{ vehicle.modelo }}
                  <span v-if="vehicle.ano"> · {{ vehicle.ano }}</span>
                  <span v-if="vehicle.placa"> · {{ vehicle.placa }}</span>
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                class="min-h-11 min-w-11 px-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-400/60 text-slate-300 hover:text-cyan-300 flex items-center justify-center gap-1 text-xs font-semibold transition"
                aria-label="Editar veículo"
                @click="startEditVehicle(vehicle)"
              >
                <Pencil class="w-4 h-4" />
                <span class="hidden sm:inline">Editar</span>
              </button>

              <button
                type="button"
                class="min-h-11 min-w-11 px-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-red-500/60 text-slate-300 hover:text-red-300 flex items-center justify-center gap-1 text-xs font-semibold transition"
                aria-label="Excluir veículo"
                @click="confirmDeleteId = confirmDeleteId === vehicle.id ? null : vehicle.id"
              >
                <Trash2 class="w-4 h-4" />
                <span class="hidden sm:inline">Excluir</span>
              </button>
            </div>
          </div>

          <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300 tabular-nums">
            <span>
              Tanque:
              <strong class="text-slate-100">{{ formatPtBr(vehicle.capacidade_tanque_litros, 1) }} L</strong>
            </span>
            <span v-if="vehicle.reserva_litros !== null">
              Reserva:
              <strong class="text-slate-100">{{ formatPtBr(vehicle.reserva_litros, 1) }} L</strong>
            </span>
            <span v-if="vehicle.pressao_dianteiro_psi !== null || vehicle.pressao_traseiro_psi !== null">
              Pneus:
              <strong class="text-slate-100">
                {{ vehicle.pressao_dianteiro_psi !== null ? formatPtBr(vehicle.pressao_dianteiro_psi, 1) : '—' }}
                /
                {{ vehicle.pressao_traseiro_psi !== null ? formatPtBr(vehicle.pressao_traseiro_psi, 1) : '—' }}
                psi
              </strong>
            </span>
          </div>

          <!-- Confirmação de exclusão em 2 etapas -->
          <div
            v-if="confirmDeleteId === vehicle.id"
            class="rounded-xl bg-red-500/15 border border-red-500/40 p-3 space-y-2.5"
          >
            <div class="flex items-start gap-2 text-xs text-red-200 leading-relaxed">
              <AlertTriangle class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>
                Excluir <strong class="text-slate-50">{{ vehicle.apelido }}</strong> apaga permanentemente todos os abastecimentos e fotos vinculados a ele.
              </span>
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <button
                type="button"
                :disabled="deletingId === vehicle.id"
                class="min-h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold"
                @click="confirmDeleteId = null"
              >
                Cancelar
              </button>
              <button
                type="button"
                :disabled="deletingId === vehicle.id"
                class="min-h-12 rounded-xl bg-red-500 hover:bg-red-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                @click="handleDeleteVehicle(vehicle)"
              >
                <LoaderCircle v-if="deletingId === vehicle.id" class="w-4 h-4 animate-spin" />
                {{ deletingId === vehicle.id ? 'Excluindo...' : 'Confirmar exclusão' }}
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              :disabled="activeVehicle?.id === vehicle.id"
              class="min-h-12 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition"
              :class="
                activeVehicle?.id === vehicle.id
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                  : 'bg-slate-950 hover:bg-slate-800 text-slate-100 border border-slate-700'
              "
              @click="selectVehicle(vehicle.id)"
            >
              <Check v-if="activeVehicle?.id === vehicle.id" class="w-4 h-4" />
              {{ activeVehicle?.id === vehicle.id ? 'Selecionado' : 'Usar agora' }}
            </button>

            <button
              type="button"
              :disabled="vehicle.is_default || settingDefaultId === vehicle.id"
              class="min-h-12 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition disabled:opacity-50"
              :class="
                vehicle.is_default
                  ? 'bg-slate-950 border-slate-800 text-amber-300'
                  : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-200'
              "
              @click="handleSetDefault(vehicle.id)"
            >
              <Star class="w-4 h-4" />
              {{
                settingDefaultId === vehicle.id
                  ? 'Salvando...'
                  : vehicle.is_default
                    ? 'Já é padrão'
                    : 'Definir padrão'
              }}
            </button>
          </div>

          <button
            type="button"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-400/50 text-amber-300 text-xs font-bold flex items-center justify-center gap-2 transition"
            @click="openMaintenanceForVehicle(vehicle.id)"
          >
            <Wrench class="w-4 h-4" />
            Manutenção &amp; Garantia
          </button>
        </li>
      </ul>
    </section>
    </template>
  </div>
</template>
