import type { Database, Tables } from '~/types/database.types'

export type UserProfile = Tables<'perfis'>
export type UserPlan = 'free' | 'pro'

export interface AiQuotaStatus {
  plano: UserPlan
  isAdmin: boolean
  proAte: string | null
  proExpired: boolean
  apoiadorOficial: boolean
  ocrUsedToday: number
  ocrDailyLimit: number
  assistantUsedToday: number
  assistantDailyLimit: number
}

function normalizeUserPlan(raw: unknown): UserPlan {
  return raw === 'pro' ? 'pro' : 'free'
}

export function useUserProfile() {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()
  const { clearPersistedUserId } = useOfflineUserId()

  const profile = useState<UserProfile | null>('user-profile:data', () => null)
  const loading = useState<boolean>('user-profile:loading', () => false)
  const loaded = useState<boolean>('user-profile:loaded', () => false)
  const aiQuota = useState<AiQuotaStatus | null>('user-profile:ai-quota', () => null)
  const loadingQuota = useState<boolean>('user-profile:ai-quota-loading', () => false)

  const userId = computed(() => user.value?.sub ?? null)

  const metadataName = computed(() => {
    const meta = user.value?.user_metadata as Record<string, unknown> | undefined
    const raw = meta?.nome
    return typeof raw === 'string' && raw.trim() ? raw.trim() : null
  })

  const displayName = computed(() => {
    if (profile.value?.nome?.trim()) {
      return profile.value.nome.trim()
    }
    if (metadataName.value) {
      return metadataName.value
    }
    if (user.value?.email) {
      return user.value.email.split('@')[0] || 'Minha Conta'
    }
    return 'Minha Conta'
  })

  const isDeactivated = computed(() => profile.value?.status === 'desativada')
  const isAdmin = computed<boolean>(() => Boolean(profile.value?.is_admin || aiQuota.value?.isAdmin))
  const proAte = computed<string | null>(() => aiQuota.value?.proAte ?? profile.value?.pro_ate ?? null)
  const proExpired = computed<boolean>(() => {
    if (aiQuota.value) {
      return aiQuota.value.proExpired
    }
    if (profile.value?.plano !== 'pro' || !profile.value?.pro_ate) {
      return false
    }
    const ms = new Date(profile.value.pro_ate).getTime()
    return Number.isFinite(ms) && ms < Date.now()
  })
  const apoiadorOficial = computed<boolean>(() =>
    Boolean(aiQuota.value?.apoiadorOficial ?? profile.value?.apoiador_oficial),
  )
  const effectivePlan = computed<UserPlan>(() => {
    if (aiQuota.value) {
      return aiQuota.value.plano
    }
    if (normalizeUserPlan(profile.value?.plano) !== 'pro') {
      return 'free'
    }
    return proExpired.value ? 'free' : 'pro'
  })
  const plan = effectivePlan

  async function fetchAiQuota(): Promise<AiQuotaStatus | null> {
    const uid = userId.value
    if (!uid) {
      aiQuota.value = null
      return null
    }
    if (import.meta.client && !navigator.onLine) {
      return aiQuota.value
    }

    loadingQuota.value = true
    try {
      const { data, error } = await supabase.rpc('get_ai_quota_status')
      if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
        return aiQuota.value
      }
      const raw = data as Record<string, unknown>
      const parsed: AiQuotaStatus = {
        plano: normalizeUserPlan(raw.plano ?? profile.value?.plano),
        isAdmin: Boolean(raw.is_admin ?? profile.value?.is_admin),
        proAte: typeof raw.pro_ate === 'string' ? raw.pro_ate : profile.value?.pro_ate ?? null,
        proExpired: Boolean(raw.pro_expired),
        apoiadorOficial: Boolean(raw.apoiador_oficial ?? profile.value?.apoiador_oficial),
        ocrUsedToday: Number(raw.ocr_used_today ?? 0),
        ocrDailyLimit: Number(raw.ocr_daily_limit ?? 5),
        assistantUsedToday: Number(raw.assistant_used_today ?? 0),
        assistantDailyLimit: Number(raw.assistant_daily_limit ?? 10),
      }
      aiQuota.value = parsed
      return parsed
    } catch {
      return aiQuota.value
    } finally {
      loadingQuota.value = false
    }
  }

  async function fetchProfile(force = false): Promise<UserProfile | null> {
    const uid = userId.value
    if (!uid) {
      profile.value = null
      loaded.value = false
      return null
    }

    if (loaded.value && !force && profile.value?.id === uid) {
      return profile.value
    }

    loading.value = true
    try {
      const { data, error } = await supabase
        .from('perfis')
        .select('*')
        .eq('id', uid)
        .maybeSingle()

      if (error) {
        throw error
      }

      if (data) {
        profile.value = data
        loaded.value = true
        return data
      }

      const fallbackName = metadataName.value || user.value?.email?.split('@')[0] || null
      const { data: inserted, error: insertError } = await supabase
        .from('perfis')
        .upsert(
          {
            id: uid,
            nome: fallbackName,
            status: 'ativa',
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single()

      if (insertError) {
        throw insertError
      }

      profile.value = inserted
      loaded.value = true
      return inserted
    } catch {
      loaded.value = true
      return profile.value
    } finally {
      loading.value = false
    }
  }

  async function updateName(nome: string): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const trimmed = nome.trim()
    if (!trimmed) {
      throw new Error('Informe um nome válido.')
    }

    const { data, error: upsertError } = await supabase
      .from('perfis')
      .upsert(
        {
          id: uid,
          nome: trimmed,
          status: profile.value?.status ?? 'ativa',
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single()

    if (upsertError) {
      throw upsertError
    }

    const { error: authError } = await supabase.auth.updateUser({
      data: { nome: trimmed },
    })

    if (authError) {
      throw authError
    }

    profile.value = data
  }

  async function updateEmail(newEmail: string): Promise<void> {
    const trimmed = newEmail.trim()
    if (!trimmed) {
      throw new Error('Informe o novo e-mail.')
    }

    const redirectTo = import.meta.client ? `${window.location.origin}/confirm` : undefined
    const { error } = await supabase.auth.updateUser(
      { email: trimmed },
      redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    )

    if (error) {
      throw error
    }
  }

  async function updatePassword(newPassword: string): Promise<void> {
    if (newPassword.length < 6) {
      throw new Error('A senha deve ter pelo menos 6 caracteres.')
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    })

    if (error) {
      throw error
    }
  }

  function clearSessionState() {
    profile.value = null
    loaded.value = false
    aiQuota.value = null
    clearPersistedUserId()
    useState<unknown[]>('active-vehicle:list').value = []
    useState<string | null>('active-vehicle:id').value = null
    useState<boolean>('active-vehicle:initialized').value = false
    useState<unknown[]>('fuel-stats:remote').value = []
    useState<string | null>('fuel-stats:loaded-vehicle-id').value = null
    useState<unknown[]>('assistant-chat:conversations').value = []
    useState<string | null>('assistant-chat:active-id').value = null
    useState<unknown[]>('assistant-chat:messages').value = []
    useState<string | null>('assistant-chat:error').value = null
    useState<boolean>('assistant-chat:schema-missing').value = false
    useState<unknown[]>('trips:list').value = []
    useState<string | null>('trips:loaded-vehicle-id').value = null
    useState<Record<string, unknown[]>>('trips:stops-by-trip').value = {}
    useState<Record<string, unknown[]>>('trips:checklists-by-trip').value = {}

    if (import.meta.client) {
      if ('caches' in window) {
        void caches.delete('pages-cache')
      }
      try {
        const keysToRemove: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (
            key &&
            (key === 'meus_veiculos:active_vehicle_id' ||
              key.startsWith('meus_veiculos:last_fuel_type:') ||
              key.startsWith('meus_veiculos:cache:vehicles:') ||
              key.startsWith('meus_veiculos:cache:entries:') ||
              key.startsWith('meus_veiculos:cache:trips:'))
          ) {
            keysToRemove.push(key)
          }
        }
        for (const key of keysToRemove) {
          localStorage.removeItem(key)
        }
      } catch {
        // Ignora erro de acesso ao localStorage
      }
    }
  }

  async function signOutAccount(redirectPath = '/login'): Promise<void> {
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch {
      // Garante limpeza local mesmo se o servidor rejeitar o token
    }
    clearSessionState()
    await navigateTo(redirectPath, { replace: true })
  }

  async function deactivateAccount(): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error } = await supabase
      .from('perfis')
      .upsert(
        {
          id: uid,
          nome: displayName.value,
          status: 'desativada',
          desativada_em: new Date().toISOString(),
        },
        { onConflict: 'id' },
      )

    if (error) {
      throw error
    }

    await signOutAccount('/login?desativada=1')
  }

  return {
    profile: readonly(profile),
    loading: readonly(loading),
    loaded: readonly(loaded),
    displayName,
    plan,
    effectivePlan,
    proAte,
    proExpired,
    apoiadorOficial,
    isAdmin,
    aiQuota: readonly(aiQuota),
    loadingQuota: readonly(loadingQuota),
    isDeactivated,
    fetchProfile,
    fetchAiQuota,
    updateName,
    updateEmail,
    updatePassword,
    deactivateAccount,
    signOutAccount,
  }
}

