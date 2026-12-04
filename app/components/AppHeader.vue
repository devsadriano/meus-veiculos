<script setup lang="ts">
import { Bike, Car, ChevronDown, Wifi, WifiOff } from 'lucide-vue-next'

const emit = defineEmits<{
  openSelector: []
}>()

const { activeVehicle, loading } = useActiveVehicle()
const { isOnline, pendingSyncCount } = useNetworkStatus()

const vehicleLabel = computed(() => {
  if (activeVehicle.value) {
    return activeVehicle.value.apelido
  }
  if (loading.value) {
    return 'Carregando...'
  }
  return 'Sem veículo'
})
</script>

<template>
  <header class="sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-800 pt-safe">
    <div class="w-full max-w-lg mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
      <button
        type="button"
        class="min-h-12 max-w-[65%] px-3.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 active:scale-[0.98] transition flex items-center gap-2.5 text-left"
        aria-label="Trocar veículo ativo"
        @click="emit('openSelector')"
      >
        <component
          :is="activeVehicle?.tipo === 'carro' ? Car : Bike"
          class="w-5 h-5 text-cyan-400 shrink-0"
        />
        <span class="font-bold text-base text-slate-50 truncate">
          {{ vehicleLabel }}
        </span>
        <ChevronDown class="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <div class="flex items-center gap-2 shrink-0">
        <span
          v-if="pendingSyncCount > 0"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold tabular-nums"
          title="Lançamentos pendentes na fila offline"
        >
          {{ pendingSyncCount }} pendente{{ pendingSyncCount > 1 ? 's' : '' }}
        </span>

        <span
          v-if="!isOnline"
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/50 text-xs font-bold"
        >
          <WifiOff class="w-3.5 h-3.5" />
          Offline
        </span>

        <span
          v-else
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-emerald-400 border border-slate-800 text-xs font-semibold"
        >
          <Wifi class="w-3.5 h-3.5" />
          Online
        </span>
      </div>
    </div>
  </header>
</template>

