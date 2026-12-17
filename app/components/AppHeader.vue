<script setup lang="ts">
import { Bell, Bike, Car, Check, ChevronDown, Menu, Plus, Wifi, WifiOff } from 'lucide-vue-next'

const emit = defineEmits<{
  openMenu: []
  openNotifications: []
}>()

const { vehicles, activeVehicle, loading, initialized, selectVehicle } = useActiveVehicle()
const { isOnline, pendingSyncCount } = useNetworkStatus()
const { unreadCount, isSubscribed, isSupported } = usePushNotifications()

const isDropdownOpen = ref(false)

const vehicleLabel = computed(() => {
  if (activeVehicle.value) {
    return activeVehicle.value.apelido
  }
  if (!initialized.value || loading.value) {
    return 'Carregando...'
  }
  return 'Sem veículo'
})

function handleSelectVehicle(id: string) {
  selectVehicle(id)
  isDropdownOpen.value = false
}

async function handleManageVehicles() {
  isDropdownOpen.value = false
  await navigateTo('/garagem')
}
</script>

<template>
  <header class="sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-800 pt-safe">
    <div class="w-full max-w-lg lg:max-w-6xl mx-auto px-4 lg:px-6 py-2.5 flex items-center justify-between gap-2">
      <!-- Seletor rápido de veículo ancorado no topo -->
      <div class="relative min-w-0">
        <button
          type="button"
          class="min-h-12 max-w-full px-3.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 active:scale-[0.98] transition flex items-center gap-2 text-left"
          :aria-expanded="isDropdownOpen"
          aria-haspopup="listbox"
          aria-label="Trocar veículo ativo"
          @click="isDropdownOpen = !isDropdownOpen"
        >
          <component
            :is="activeVehicle?.tipo === 'carro' ? Car : Bike"
            class="w-5 h-5 text-cyan-400 shrink-0"
          />
          <span class="font-bold text-base text-slate-50 truncate">
            {{ vehicleLabel }}
          </span>
          <span
            v-if="activeVehicle"
            class="hidden lg:inline text-xs font-normal text-slate-400 truncate"
          >
            · {{ activeVehicle.marca }} {{ activeVehicle.modelo }}
          </span>
          <ChevronDown
            class="w-4 h-4 text-slate-400 shrink-0 transition-transform"
            :class="isDropdownOpen ? 'rotate-180 text-cyan-400' : ''"
          />
        </button>

        <!-- Backdrop invisível para fechar ao clicar fora -->
        <div
          v-if="isDropdownOpen"
          class="fixed inset-0 z-30"
          aria-hidden="true"
          @click="isDropdownOpen = false"
        />

        <!-- Dropdown ancorado abaixo do botão no topo -->
        <div
          v-if="isDropdownOpen"
          class="absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] z-40 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-2 space-y-2"
          role="listbox"
          aria-label="Selecionar veículo"
        >
          <div class="px-2 pt-1 pb-0.5 flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Trocar veículo
            </span>
            <span class="text-[11px] text-slate-500 tabular-nums">
              {{ vehicles.length }} cadastrado{{ vehicles.length === 1 ? '' : 's' }}
            </span>
          </div>

          <div
            v-if="vehicles.length === 0"
            class="rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300"
          >
            Nenhum veículo cadastrado ainda.
          </div>

          <ul v-else class="space-y-1 max-h-64 overflow-y-auto">
            <li v-for="vehicle in vehicles" :key="vehicle.id">
              <button
                type="button"
                class="w-full min-h-12 px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2.5 text-left"
                :class="
                  activeVehicle?.id === vehicle.id
                    ? 'bg-cyan-500/15 border-cyan-400 text-slate-50'
                    : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600'
                "
                @click="handleSelectVehicle(vehicle.id)"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <component
                    :is="vehicle.tipo === 'carro' ? Car : Bike"
                    class="w-4 h-4 shrink-0"
                    :class="activeVehicle?.id === vehicle.id ? 'text-cyan-400' : 'text-slate-400'"
                  />
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="font-bold text-sm truncate">{{ vehicle.apelido }}</span>
                      <span
                        v-if="vehicle.is_default"
                        class="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-bold shrink-0"
                      >
                        Padrão
                      </span>
                    </div>
                    <p class="text-[11px] text-slate-400 truncate tabular-nums">
                      {{ vehicle.marca }} {{ vehicle.modelo }} · {{ Number(vehicle.capacidade_tanque_litros).toFixed(1).replace('.', ',') }} L
                    </p>
                  </div>
                </div>

                <Check
                  v-if="activeVehicle?.id === vehicle.id"
                  class="w-4 h-4 text-cyan-400 shrink-0"
                />
              </button>
            </li>
          </ul>

          <button
            type="button"
            class="w-full min-h-12 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
            @click="handleManageVehicles"
          >
            <Plus class="w-4 h-4" />
            Gerenciar / Adicionar Veículo
          </button>
        </div>
      </div>

      <!-- Direita: Status + Menu Sanduíche -->
      <div class="flex items-center gap-2 shrink-0">
        <span
          v-if="pendingSyncCount > 0"
          class="inline-flex items-center px-2 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold tabular-nums"
          title="Lançamentos pendentes na fila offline"
        >
          {{ pendingSyncCount }}
        </span>

        <span
          v-if="!isOnline"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/50 text-xs font-bold"
        >
          <WifiOff class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Offline</span>
        </span>

        <span
          v-else
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-emerald-400 border border-slate-800 text-xs font-semibold"
        >
          <Wifi class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Online</span>
        </span>

        <button
          type="button"
          class="relative min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 active:scale-[0.98] flex items-center justify-center text-slate-200 transition"
          aria-label="Abrir notificações"
          @click="emit('openNotifications')"
        >
          <Bell class="w-5 h-5" />
          <span
            v-if="unreadCount > 0"
            class="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-red-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums"
          >
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
          <span
            v-else-if="isSupported && !isSubscribed"
            class="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-amber-400"
            title="Push não ativado neste aparelho"
          />
        </button>

        <button
          type="button"
          class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 active:scale-[0.98] flex items-center justify-center text-slate-200 transition"
          aria-label="Abrir menu da conta"
          @click="emit('openMenu')"
        >
          <Menu class="w-5 h-5" />
        </button>
      </div>
    </div>
  </header>
</template>
