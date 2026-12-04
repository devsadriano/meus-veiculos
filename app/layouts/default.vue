<script setup lang="ts">
const user = useSupabaseUser()
const { activeVehicle, fetchVehicles } = useActiveVehicle()
const { isOnline, pendingSyncCount } = useNetworkStatus()
const { refreshQueue, syncPendingEntries } = useFuelQueue()
const { fetchEntries } = useFuelStats()

const isSelectorOpen = ref(false)

async function initUserSessionData(uid: string | null) {
  if (!uid) {
    return
  }
  await fetchVehicles()
  await refreshQueue()
  if (isOnline.value && pendingSyncCount.value > 0) {
    await syncPendingEntries()
    if (activeVehicle.value) {
      await fetchEntries(activeVehicle.value.id)
    }
  }
}

onMounted(() => {
  void initUserSessionData(user.value?.sub ?? null)
})

watch(
  () => user.value?.sub,
  (uid) => {
    void initUserSessionData(uid ?? null)
  },
)

watch(isOnline, async (online) => {
  if (online && user.value?.sub && pendingSyncCount.value > 0) {
    const result = await syncPendingEntries()
    if (result.synced > 0 && activeVehicle.value) {
      await fetchEntries(activeVehicle.value.id)
    }
  }
})
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-50 flex flex-col">
    <AppHeader @open-selector="isSelectorOpen = true" />

    <main class="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-28">
      <slot />
    </main>

    <BottomNav />
    <VehicleSelectorSheet v-model="isSelectorOpen" />
  </div>
</template>
