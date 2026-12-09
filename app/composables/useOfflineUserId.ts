const LAST_USER_ID_KEY = 'meus_veiculos:last_user_id'

export function useOfflineUserId() {
  const user = useSupabaseUser()
  const { isOnline } = useNetworkStatus()

  const persistedUserId = useState<string | null>('offline-auth:last-uid', () => null)

  function hydratePersistedUserId(): string | null {
    if (!import.meta.client) {
      return null
    }
    try {
      const stored = localStorage.getItem(LAST_USER_ID_KEY)
      persistedUserId.value = stored && stored.trim() ? stored.trim() : null
      return persistedUserId.value
    } catch {
      return null
    }
  }

  function persistUserId(uid: string | null) {
    if (!import.meta.client) {
      return
    }
    try {
      if (uid && uid.trim()) {
        localStorage.setItem(LAST_USER_ID_KEY, uid.trim())
        persistedUserId.value = uid.trim()
      }
    } catch {
      // Ignora falha de acesso ao localStorage em modo privado restrito
    }
  }

  function clearPersistedUserId() {
    persistedUserId.value = null
    if (!import.meta.client) {
      return
    }
    try {
      localStorage.removeItem(LAST_USER_ID_KEY)
    } catch {
      // Ignora erro de acesso ao localStorage
    }
  }

  const effectiveUserId = computed<string | null>(() => {
    const authUid = user.value?.sub ?? null
    if (authUid) {
      return authUid
    }
    if (!isOnline.value) {
      return persistedUserId.value
    }
    return null
  })

  return {
    persistedUserId: readonly(persistedUserId),
    effectiveUserId,
    hydratePersistedUserId,
    persistUserId,
    clearPersistedUserId,
  }
}
