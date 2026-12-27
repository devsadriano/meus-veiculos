import { getCurrentScope } from 'vue'

const LAST_USER_ID_KEY = 'meus_veiculos:last_user_id'

function readStoredUserId(): string | null {
  if (!import.meta.client) {
    return null
  }
  try {
    const stored = localStorage.getItem(LAST_USER_ID_KEY)
    return stored && stored.trim() ? stored.trim() : null
  } catch {
    return null
  }
}

export function useOfflineUserId() {
  const user = useSupabaseUser()
  const session = useSupabaseSession()

  const persistedUserId = useState<string | null>('offline-auth:last-uid', () => readStoredUserId())

  if (import.meta.client && !persistedUserId.value) {
    const stored = readStoredUserId()
    if (stored) {
      persistedUserId.value = stored
    }
  }

  function hydratePersistedUserId(): string | null {
    const stored = readStoredUserId()
    persistedUserId.value = stored
    return stored
  }

  function persistUserId(uid: string | null) {
    if (!import.meta.client) {
      return
    }
    try {
      if (uid && uid.trim()) {
        const trimmed = uid.trim()
        localStorage.setItem(LAST_USER_ID_KEY, trimmed)
        persistedUserId.value = trimmed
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

  function resolveLiveAuthUid(): string | null {
    const sessionUserId = (session.value as { user?: { id?: string } } | null)?.user?.id ?? null
    return (
      user.value?.sub ??
      (user.value as { id?: string } | null)?.id ??
      sessionUserId ??
      null
    )
  }

  const initialAuthUid = resolveLiveAuthUid()
  if (import.meta.client && initialAuthUid && initialAuthUid !== persistedUserId.value) {
    persistUserId(initialAuthUid)
  }

  if (import.meta.client && getCurrentScope()) {
    watch(
      () => resolveLiveAuthUid(),
      (uid) => {
        if (uid && uid !== persistedUserId.value) {
          persistUserId(uid)
        }
      },
    )
  }

  // Usa o usuário autenticado ou, se a sessão/JWT não puder ser validada (offline ou rede instável),
  // cai no último usuário logado neste aparelho. O logout explícito limpa esse ID.
  const effectiveUserId = computed<string | null>(() => {
    return resolveLiveAuthUid() ?? persistedUserId.value
  })

  return {
    persistedUserId: readonly(persistedUserId),
    effectiveUserId,
    hydratePersistedUserId,
    persistUserId,
    clearPersistedUserId,
  }
}
