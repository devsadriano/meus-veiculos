<script setup lang="ts">
import { Bike, Car, Check, LogOut, Plus, X } from 'lucide-vue-next'

const isOpen = defineModel<boolean>({ required: true })

const supabase = useSupabaseClient()
const user = useSupabaseUser()
const { vehicles, activeVehicle, selectVehicle } = useActiveVehicle()

const signingOut = ref(false)

function handleSelect(id: string) {
  selectVehicle(id)
  isOpen.value = false
}

async function handleGoToGarage() {
  isOpen.value = false
  await navigateTo('/garagem')
}

async function handleSignOut() {
  signingOut.value = true
  try {
    await supabase.auth.signOut()
    isOpen.value = false
    await navigateTo('/login')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Selecionar veículo"
    >
      <div
        class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
        @click="isOpen = false"
      />

      <div class="relative w-full max-w-lg rounded-t-2xl bg-slate-900 border-t border-x border-slate-700 px-4 pt-4 pb-6 pb-safe shadow-2xl">
        <div class="flex items-center justify-between mb-3">
          <div>
            <h2 class="text-lg font-bold text-slate-50">
              Veículo ativo
            </h2>
            <p class="text-xs text-slate-400">
              Troca rápida na bomba ou na estrada
            </p>
          </div>
          <button
            type="button"
            class="min-h-12 min-w-12 flex items-center justify-center rounded-xl bg-slate-800 text-slate-300 hover:text-slate-50"
            aria-label="Fechar seletor"
            @click="isOpen = false"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div v-if="vehicles.length === 0" class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-sm text-slate-300 mb-4">
          Nenhum veículo cadastrado ainda. Cadastre sua moto ou carro na Garagem.
        </div>

        <ul v-else class="space-y-2 max-h-[50dvh] overflow-y-auto mb-4">
          <li v-for="vehicle in vehicles" :key="vehicle.id">
            <button
              type="button"
              class="w-full min-h-14 px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 text-left"
              :class="
                activeVehicle?.id === vehicle.id
                  ? 'bg-cyan-500/10 border-cyan-400 text-slate-50'
                  : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600'
              "
              @click="handleSelect(vehicle.id)"
            >
              <div class="flex items-center gap-3 min-w-0">
                <component
                  :is="vehicle.tipo === 'carro' ? Car : Bike"
                  class="w-5 h-5 shrink-0"
                  :class="activeVehicle?.id === vehicle.id ? 'text-cyan-400' : 'text-slate-400'"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="font-bold text-base truncate">{{ vehicle.apelido }}</span>
                    <span
                      v-if="vehicle.is_default"
                      class="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 text-[11px] font-semibold shrink-0"
                    >
                      Padrão
                    </span>
                  </div>
                  <p class="text-xs text-slate-400 truncate">
                    {{ vehicle.marca }} {{ vehicle.modelo }} · Tanque {{ Number(vehicle.capacidade_tanque_litros).toFixed(1) }} L
                  </p>
                </div>
              </div>

              <Check
                v-if="activeVehicle?.id === vehicle.id"
                class="w-5 h-5 text-cyan-400 shrink-0"
              />
            </button>
          </li>
        </ul>

        <div class="space-y-2.5 pt-2 border-t border-slate-800">
          <button
            type="button"
            class="w-full min-h-13 px-4 rounded-xl bg-cyan-400 text-slate-950 font-bold text-base flex items-center justify-center gap-2 active:scale-[0.99] transition"
            @click="handleGoToGarage"
          >
            <Plus class="w-5 h-5" />
            Gerenciar / Adicionar Veículo
          </button>

          <div class="flex items-center justify-between gap-3 pt-1">
            <span class="text-xs text-slate-400 truncate">
              {{ user?.email ?? 'Conta conectada' }}
            </span>
            <button
              type="button"
              :disabled="signingOut"
              class="min-h-12 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold flex items-center gap-2 shrink-0 disabled:opacity-50"
              @click="handleSignOut"
            >
              <LogOut class="w-4 h-4 text-amber-400" />
              {{ signingOut ? 'Saindo...' : 'Sair' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

