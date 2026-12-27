<script setup lang="ts">
import { Fuel, Plus, Receipt, Trash2, X } from 'lucide-vue-next'
import { getFuelTypeLabel, parsePtBrNumber, type FuelEntryRecord } from '~/utils/fuelCalculations'
import {
  TRIP_EXPENSE_CATEGORY_OPTIONS,
  getExpenseCategoryLabel,
  type TripExpenseCategory,
  type TripExpenseRecord,
  type TripRecord,
  type TripSummaryMetrics,
} from '~/utils/tripHelpers'

const props = defineProps<{
  trip: TripRecord
  metrics: TripSummaryMetrics
  entries: readonly FuelEntryRecord[]
  expenses: readonly TripExpenseRecord[]
  isOnline: boolean
}>()

const emit = defineEmits<{
  openNewFuel: []
  openEditFuel: [entry: FuelEntryRecord]
  notify: [message: string]
  error: [message: string]
}>()

const { addTripExpense, deleteTripExpense } = useTrips()

const showAddExpense = ref(false)
const categoria = ref<TripExpenseCategory>('pedagio')
const descricao = ref('')
const valorStr = ref('')
const observacoes = ref('')
const saving = ref(false)

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : dateFormatter.format(d)
}

function formatDecimal(val: number | null, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return '—'
  }
  return val.toFixed(decimals).replace('.', ',')
}

async function handleSaveExpense() {
  const valorParsed = parsePtBrNumber(valorStr.value)
  if (!descricao.value.trim() || valorParsed === null || valorParsed < 0) {
    emit('error', 'Informe uma descrição e um valor válido para o gasto.')
    return
  }

  saving.value = true
  try {
    const res = await addTripExpense({
      trip: props.trip,
      categoria: categoria.value,
      descricao: descricao.value,
      valor: valorParsed,
      observacoes: observacoes.value,
    })
    descricao.value = ''
    valorStr.value = ''
    observacoes.value = ''
    showAddExpense.value = false
    emit(
      'notify',
      res.queuedOffline
        ? 'Gasto salvo na fila offline — será enviado ao reconectar.'
        : 'Gasto adicionado à viagem.',
    )
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Erro ao salvar gasto.')
  } finally {
    saving.value = false
  }
}

async function handleDeleteExpense(expense: TripExpenseRecord) {
  try {
    await deleteTripExpense(expense)
    emit('notify', 'Gasto removido.')
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Erro ao remover gasto.')
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Consolidado financeiro da viagem -->
    <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5 tabular-nums">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold uppercase tracking-wider text-slate-400">
          Custo total da viagem
        </span>
        <span class="text-xl font-extrabold text-cyan-300">
          {{ currencyFormatter.format(metrics.totalGastoGeral) }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2">
          <span class="block text-[10px] uppercase text-slate-500">Combustível</span>
          <strong class="text-slate-100">{{ currencyFormatter.format(metrics.totalGasto) }}</strong>
        </div>
        <div class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2">
          <span class="block text-[10px] uppercase text-slate-500">Outros gastos</span>
          <strong class="text-amber-300">{{ currencyFormatter.format(metrics.totalGastosExtras) }}</strong>
        </div>
      </div>
      <p v-if="metrics.custoGeralPorKm !== null" class="text-[11px] text-slate-400">
        Custo geral por km rodado: <strong class="text-slate-200">R$ {{ formatDecimal(metrics.custoGeralPorKm, 2) }}/km</strong>
      </p>
    </div>

    <!-- Gastos Extras + Abastecimentos em 2 colunas no Desktop -->
    <div class="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
      <!-- Outros gastos (pedágio, hotel, alimentação...) -->
      <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
          Pedágios, Hotel & Extras ({{ expenses.length }})
        </h3>
        <button
          v-if="!showAddExpense"
          type="button"
          class="min-h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5"
          @click="showAddExpense = true"
        >
          <Plus class="w-3.5 h-3.5" />
          Novo gasto
        </button>
      </div>

      <form
        v-if="showAddExpense"
        class="rounded-2xl bg-slate-900 border border-cyan-500/40 p-4 space-y-3"
        @submit.prevent="handleSaveExpense"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
            Registrar Gasto Extra
          </span>
          <button type="button" class="text-slate-400 p-1" @click="showAddExpense = false">
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <select
            v-model="categoria"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 focus:outline-none focus:border-cyan-400"
          >
            <option v-for="opt in TRIP_EXPENSE_CATEGORY_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>

          <input
            v-model="valorStr"
            type="text"
            inputmode="decimal"
            required
            placeholder="Valor (R$)"
            class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 tabular-nums"
          />
        </div>

        <input
          v-model="descricao"
          type="text"
          required
          placeholder="Ex.: Pousada Maringá / Pedágio PR-151"
          class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
        />

        <input
          v-model="observacoes"
          type="text"
          placeholder="Observação (opcional)"
          class="w-full min-h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
        />

        <button
          type="submit"
          :disabled="saving"
          class="w-full min-h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs uppercase tracking-wider"
        >
          {{ saving ? 'Salvando...' : 'Salvar gasto' }}
        </button>
      </form>

      <div
        v-if="expenses.length === 0 && !showAddExpense"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-center text-xs text-slate-400"
      >
        Sem pedágios, hospedagem ou outros gastos extras lançados.
      </div>

      <ul v-else-if="expenses.length > 0" class="space-y-2">
        <li
          v-for="exp in expenses"
          :key="exp.id"
          class="rounded-2xl bg-slate-900 border border-slate-800 p-3 flex items-center justify-between gap-2"
        >
          <div class="flex items-start gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
              <Receipt class="w-4 h-4 text-amber-400" />
            </div>
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-100 truncate">
                {{ exp.descricao }}
              </p>
              <p class="text-[11px] text-slate-400">
                {{ getExpenseCategoryLabel(exp.categoria) }} · {{ formatDateTime(exp.data_hora) }}
              </p>
              <p v-if="exp.observacoes" class="text-[11px] text-slate-500 truncate">
                {{ exp.observacoes }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span class="text-sm font-extrabold text-amber-300 tabular-nums">
              {{ currencyFormatter.format(Number(exp.valor)) }}
            </span>
            <button
              type="button"
              class="text-slate-500 hover:text-red-400 p-1"
              aria-label="Excluir gasto"
              @click="handleDeleteExpense(exp)"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </li>
      </ul>
    </div>

    <!-- Abastecimentos vinculados -->
    <div class="space-y-2.5 pt-1">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">
          Abastecimentos vinculados ({{ entries.length }})
        </h3>
        <button
          type="button"
          class="min-h-10 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5"
          @click="emit('openNewFuel')"
        >
          <Fuel class="w-3.5 h-3.5" />
          Abastecer
        </button>
      </div>

      <div
        v-if="entries.length === 0"
        class="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center text-xs text-slate-400"
      >
        Nenhum abastecimento vinculado a esta viagem ainda.
      </div>

      <ul v-else class="space-y-2.5">
        <li
          v-for="entry in entries"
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
              @click="emit('openEditFuel', entry)"
            >
              Editar
            </button>
          </div>
        </li>
      </ul>
      </div>
    </div>
  </div>
</template>

