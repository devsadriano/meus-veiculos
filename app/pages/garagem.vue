<script setup lang="ts">
import { Bike, Car, Check, Plus, Star, Wrench, ChevronDown, ChevronUp } from 'lucide-vue-next'

const {
  vehicles,
  activeVehicle,
  loading,
  error: vehicleError,
  selectVehicle,
  createVehicle,
  setDefaultVehicle,
} = useActiveVehicle()

const showForm = ref(false)
const saving = ref(false)
const settingDefaultId = ref<string | null>(null)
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
const isDefault = ref(false)

watch(
  () => vehicles.value.length,
  (len) => {
    if (len === 0) {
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

function resetForm() {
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
  isDefault.value = false
}

async function handleCreateVehicle() {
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

  saving.value = true
  try {
    const created = await createVehicle({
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
      is_default: isDefault.value,
    })
    formSuccess.value = `${created.apelido} cadastrado e selecionado como veículo ativo.`
    resetForm()
    showForm.value = false
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'Erro ao cadastrar veículo.'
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
        type="button"
        class="min-h-12 px-3.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-sm font-bold text-cyan-400 flex items-center gap-1.5 shrink-0"
        @click="showForm = !showForm"
      >
        <Plus class="w-4 h-4" />
        Novo
        <component :is="showForm ? ChevronUp : ChevronDown" class="w-4 h-4 text-slate-400" />
      </button>
    </div>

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

    <!-- Formulário de cadastro -->
    <section
      v-if="showForm"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4"
    >
      <h2 class="text-base font-bold text-slate-100">
        Adicionar Veículo
      </h2>

      <form class="space-y-3.5" @submit.prevent="handleCreateVehicle">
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
          {{ saving ? 'Salvando...' : 'Salvar Veículo' }}
        </button>
      </form>
    </section>

    <!-- Lista de veículos -->
    <section class="space-y-2.5">
      <h2 class="text-sm font-bold uppercase tracking-wider text-slate-300 px-1">
        Meus Veículos ({{ vehicles.length }})
      </h2>

      <div v-if="loading && vehicles.length === 0" class="space-y-2">
        <div class="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
      </div>

      <div
        v-else-if="vehicles.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-sm text-slate-300"
      >
        Nenhum veículo cadastrado ainda. Use o formulário acima para adicionar o primeiro.
      </div>

      <ul v-else class="space-y-3">
        <li
          v-for="vehicle in vehicles"
          :key="vehicle.id"
          class="rounded-2xl bg-slate-900 border p-4 space-y-3 transition"
          :class="activeVehicle?.id === vehicle.id ? 'border-cyan-400/70' : 'border-slate-800'"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
                <component
                  :is="vehicle.tipo === 'carro' ? Car : Bike"
                  class="w-5 h-5"
                  :class="activeVehicle?.id === vehicle.id ? 'text-cyan-400' : 'text-slate-400'"
                />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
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
                </div>
                <p class="text-xs text-slate-400 truncate">
                  {{ vehicle.marca }} {{ vehicle.modelo }}
                  <span v-if="vehicle.ano"> · {{ vehicle.ano }}</span>
                  <span v-if="vehicle.placa"> · {{ vehicle.placa }}</span>
                </p>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300 tabular-nums">
            <span>Tanque: <strong class="text-slate-100">{{ Number(vehicle.capacidade_tanque_litros).toFixed(1).replace('.', ',') }} L</strong></span>
            <span v-if="vehicle.reserva_litros !== null">
              Reserva: <strong class="text-slate-100">{{ Number(vehicle.reserva_litros).toFixed(1).replace('.', ',') }} L</strong>
            </span>
            <span v-if="vehicle.pressao_dianteiro_psi !== null || vehicle.pressao_traseiro_psi !== null">
              Pneus: <strong class="text-slate-100">{{ vehicle.pressao_dianteiro_psi ?? '—' }} / {{ vehicle.pressao_traseiro_psi ?? '—' }} psi</strong>
            </span>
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
        </li>
      </ul>
    </section>

    <!-- Fase 3 em breve -->
    <section class="rounded-2xl bg-slate-900/70 border border-slate-800 p-4 flex items-start gap-3">
      <div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
        <Wrench class="w-5 h-5 text-amber-400" />
      </div>
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-bold text-slate-100">
            Manutenção & Garantia
          </h2>
          <span class="px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-bold uppercase">
            Em breve · Fase 3
          </span>
        </div>
        <p class="text-xs text-slate-400 leading-relaxed">
          Alertas por marco fixo de garantia, planos editáveis e controle de itens de desgaste por odômetro real serão liberados na Fase 3.
        </p>
      </div>
    </section>
  </div>
</template>

