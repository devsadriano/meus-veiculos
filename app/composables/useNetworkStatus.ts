const listenersRegistered = ref(false)

export function useNetworkStatus() {
  const isOnline = useState<boolean>('network-is-online', () => true)
  const pendingSyncCount = useState<number>('fuel-pending-sync-count', () => 0)

  if (import.meta.client && !listenersRegistered.value) {
    listenersRegistered.value = true
    isOnline.value = navigator.onLine

    const updateStatus = () => {
      isOnline.value = navigator.onLine
    }

    window.addEventListener('online', updateStatus)
    window.addEventListener('offline', updateStatus)
  }

  function setPendingSyncCount(count: number) {
    pendingSyncCount.value = Math.max(0, Math.floor(count))
  }

  return {
    isOnline: readonly(isOnline),
    pendingSyncCount: readonly(pendingSyncCount),
    setPendingSyncCount,
  }
}

