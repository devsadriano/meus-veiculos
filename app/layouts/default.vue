<script setup lang="ts">
import { Ban, LogOut } from 'lucide-vue-next'

const supabase = useSupabaseClient()
const user = useSupabaseUser()
const {
  effectiveUserId,
  persistedUserId,
  hydratePersistedUserId,
  persistUserId,
} = useOfflineUserId()
const {
  activeVehicle,
  fetchVehicles,
  hydrateVehiclesFromCache,
  getPreferredVehicleId,
} = useActiveVehicle()
const { isOnline, pendingSyncCount } = useNetworkStatus()
const { refreshQueue, syncPendingEntries } = useFuelQueue()
const { hydrateEntriesFromCache, fetchEntries } = useFuelStats()
const { fetchTrips } = useTrips()
const { pendingTripCount, refreshTripQueue, syncPendingTripActions } = useTripQueue()
const { profile, isDeactivated, fetchProfile, signOutAccount } = useUserProfile()
const { initPushState, fetchPreferences, fetchNotifications } = usePushNotifications()

const isMenuOpen = ref(false)
const isNotificationsOpen = ref(false)
const lastBootUid = ref<string | null>(null)

async function initUserSessionData(uid: string | null) {
  if (!uid) {
    lastBootUid.value = null
    return
  }
  if (lastBootUid.value === uid) {
    return
  }
  lastBootUid.value = uid

  if (user.value?.sub) {
    persistUserId(user.value.sub)
  }

  // Hidrata imediatamente (0ms) a partir do cache local para evitar flash/skeleton
  hydrateVehiclesFromCache(uid, { markInitializedOnMiss: !isOnline.value })
  const prefVehicleId = getPreferredVehicleId()
  if (prefVehicleId) {
    hydrateEntriesFromCache(prefVehicleId, uid)
  }

  if (!isOnline.value) {
    const targetVid = activeVehicle.value?.id ?? prefVehicleId
    await Promise.all([
      refreshQueue(),
      refreshTripQueue(),
      targetVid ? fetchEntries(targetVid) : Promise.resolve([]),
      targetVid ? fetchTrips(targetVid) : Promise.resolve([]),
    ])
    return
  }

  // Dispara todas as buscas iniciais em paralelo em 1 única rodada de rede
  await Promise.all([
    fetchProfile(),
    fetchVehicles(true),
    refreshQueue(),
    refreshTripQueue(),
    initPushState(),
    prefVehicleId ? fetchEntries(prefVehicleId) : Promise.resolve([]),
    prefVehicleId ? fetchTrips(prefVehicleId, true) : Promise.resolve([]),
  ])

  if (isDeactivated.value) {
    return
  }

  // Se o veículo ativo resolvido pelo banco diferir do preferido inicial, carrega seus dados
  if (activeVehicle.value && activeVehicle.value.id !== prefVehicleId) {
    await Promise.all([
      fetchEntries(activeVehicle.value.id),
      fetchTrips(activeVehicle.value.id, true),
    ])
  }

  if (isOnline.value && (pendingSyncCount.value > 0 || pendingTripCount.value > 0)) {
    await Promise.all([
      pendingSyncCount.value > 0 ? syncPendingEntries() : Promise.resolve(),
      pendingTripCount.value > 0 ? syncPendingTripActions() : Promise.resolve(),
    ])
    if (activeVehicle.value) {
      await Promise.all([
        fetchEntries(activeVehicle.value.id),
        fetchTrips(activeVehicle.value.id, true),
      ])
    }
  }
}

onMounted(() => {
  hydratePersistedUserId()
  if (user.value?.sub) {
    persistUserId(user.value.sub)
  }
  void initUserSessionData(effectiveUserId.value)
})

watch(
  () => user.value?.sub,
  (uid) => {
    if (uid) {
      persistUserId(uid)
    }
  },
)

watch(
  () => effectiveUserId.value,
  (uid) => {
    void initUserSessionData(uid ?? null)
  },
)

watch(isOnline, async (online) => {
  if (!online) {
    return
  }
  const activeUid = user.value?.sub ?? persistedUserId.value
  if (!activeUid) {
    return
  }
  try {
    await supabase.auth.getSession()
  } catch {
    // Mantém tentativa normal abaixo se sessão ainda estiver válida
  }
  await fetchProfile()
  if (isDeactivated.value) {
    return
  }
  await Promise.all([
    fetchVehicles(true),
    fetchPreferences(),
    fetchNotifications(),
  ])
  if (pendingSyncCount.value > 0) {
    await syncPendingEntries()
  }
  if (pendingTripCount.value > 0) {
    await syncPendingTripActions()
  }
  if (activeVehicle.value) {
    await Promise.all([
      fetchEntries(activeVehicle.value.id),
      fetchTrips(activeVehicle.value.id, true),
    ])
  }
})

const deactivatedAtLabel = computed(() => {
  const raw = profile.value?.desativada_em
  if (!raw) {
    return null
  }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
})
</script>

<template>
  <div v-if="isDeactivated" class="min-h-dvh bg-slate-950 text-slate-50 flex items-center justify-center p-4 pt-safe pb-safe">
    <div class="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4 shadow-2xl">
      <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
        <Ban class="w-7 h-7 text-amber-300" />
      </div>
      <div class="space-y-1.5">
        <h1 class="text-xl font-extrabold text-slate-50">
          Conta desativada
        </h1>
        <p class="text-sm text-slate-300 leading-relaxed">
          Esta conta foi desativada
          <span v-if="deactivatedAtLabel">em {{ deactivatedAtLabel }}</span>
          e está bloqueada para acesso. Seus dados continuam preservados no banco.
        </p>
      </div>
      <button
        type="button"
        class="w-full min-h-13 px-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
        @click="signOutAccount('/login')"
      >
        <LogOut class="w-4 h-4" />
        Sair / Voltar para o Login
      </button>
    </div>
  </div>

  <div v-else class="min-h-dvh bg-slate-950 text-slate-50 flex flex-col lg:flex-row">
    <AppSidebar />

    <div class="flex-1 min-w-0 flex flex-col">
      <AppHeader
        @open-menu="isMenuOpen = true"
        @open-notifications="isNotificationsOpen = true"
      />

      <main class="flex-1 w-full max-w-lg lg:max-w-6xl mx-auto px-4 lg:px-6 pt-4 lg:pt-6 pb-28 lg:pb-10">
        <slot />
      </main>

      <BottomNav />
    </div>

    <AccountDrawer v-model="isMenuOpen" />
    <NotificationsModal v-model="isNotificationsOpen" />
  </div>
</template>
