import type { Database } from '~/types/database.types'
import type { UserPlan } from '~/composables/useUserProfile'
import type {
  AdminDailyAiPoint,
  AdminOverview,
  AdminUserRow,
} from '~/utils/adminHelpers'

function extractAdminErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const obj = err as { message?: string; details?: string; code?: string }
    const msg = obj.message || obj.details || ''
    if (msg.includes('ADMIN_REQUIRED') || obj.code === '42501') {
      return 'Acesso restrito a contas administradoras ativas.'
    }
    if (msg.includes('CANNOT_LOCKOUT_SELF')) {
      return 'Por segurança, você não pode desativar ou remover o admin da própria conta logada.'
    }
    if (msg.trim()) {
      return msg.trim()
    }
  }
  return fallback
}

function parseOverview(raw: unknown): AdminOverview | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null
  }
  const obj = raw as Record<string, unknown>
  const seriesRaw = Array.isArray(obj.daily_ai_series) ? obj.daily_ai_series : []
  const dailyAiSeries: AdminDailyAiPoint[] = seriesRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      day: String(item.day ?? ''),
      ocr: Number(item.ocr ?? 0),
      assistente: Number(item.assistente ?? 0),
      total: Number(item.total ?? 0),
    }))

  return {
    totalUsers: Number(obj.total_users ?? 0),
    activeUsers: Number(obj.active_users ?? 0),
    deactivatedUsers: Number(obj.deactivated_users ?? 0),
    proUsers: Number(obj.pro_users ?? 0),
    freeUsers: Number(obj.free_users ?? 0),
    adminUsers: Number(obj.admin_users ?? 0),
    supportersCount: Number(obj.supporters_count ?? 0),
    totalVehicles: Number(obj.total_vehicles ?? 0),
    totalFuelEntries: Number(obj.total_fuel_entries ?? 0),
    aiGlobal24h: Number(obj.ai_global_24h ?? 0),
    aiGlobalDailyLimit: Number(obj.ai_global_daily_limit ?? 250),
    aiOcr24h: Number(obj.ai_ocr_24h ?? 0),
    aiAssistant24h: Number(obj.ai_assistant_24h ?? 0),
    ai7dTotal: Number(obj.ai_7d_total ?? 0),
    ai30dTotal: Number(obj.ai_30d_total ?? 0),
    aiOcr30d: Number(obj.ai_ocr_30d ?? 0),
    aiAssistant30d: Number(obj.ai_assistant_30d ?? 0),
    dailyAiSeries,
  }
}

function parseUsersList(raw: unknown): AdminUserRow[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id ?? ''),
      email: String(item.email ?? ''),
      nome: String(item.nome ?? 'Usuário'),
      plano: item.plano === 'pro' ? 'pro' : 'free',
      proAte: typeof item.pro_ate === 'string' ? item.pro_ate : null,
      proExpired: Boolean(item.pro_expired),
      apoiadorOficial: Boolean(item.apoiador_oficial),
      isAdmin: Boolean(item.is_admin),
      status: item.status === 'desativada' ? 'desativada' : 'ativa',
      desativadaEm: typeof item.desativada_em === 'string' ? item.desativada_em : null,
      createdAt: String(item.created_at ?? ''),
      lastSignInAt: typeof item.last_sign_in_at === 'string' ? item.last_sign_in_at : null,
      emailConfirmedAt:
        typeof item.email_confirmed_at === 'string' ? item.email_confirmed_at : null,
      vehiclesCount: Number(item.vehicles_count ?? 0),
      entriesCount: Number(item.entries_count ?? 0),
      ocr24h: Number(item.ocr_24h ?? 0),
      assistant24h: Number(item.assistant_24h ?? 0),
      ai30d: Number(item.ai_30d ?? 0),
    }))
}

export function useAdminPanel() {
  const supabase = useSupabaseClient<Database>()

  const overview = useState<AdminOverview | null>('admin-panel:overview', () => null)
  const users = useState<AdminUserRow[]>('admin-panel:users', () => [])
  const loading = useState<boolean>('admin-panel:loading', () => false)
  const updatingUserId = useState<string | null>('admin-panel:updating-user', () => null)
  const error = useState<string | null>('admin-panel:error', () => null)

  async function fetchAdminData(): Promise<void> {
    loading.value = true
    error.value = null
    try {
      const [overviewRes, usersRes] = await Promise.all([
        supabase.rpc('admin_get_overview'),
        supabase.rpc('admin_list_users'),
      ])

      if (overviewRes.error) {
        throw overviewRes.error
      }
      if (usersRes.error) {
        throw usersRes.error
      }

      overview.value = parseOverview(overviewRes.data)
      users.value = parseUsersList(usersRes.data)
    } catch (err) {
      error.value = extractAdminErrorMessage(err, 'Erro ao carregar dados do Painel Admin.')
    } finally {
      loading.value = false
    }
  }

  async function updateUserAccount(
    targetUserId: string,
    changes: {
      plano?: UserPlan
      status?: 'ativa' | 'desativada'
      isAdmin?: boolean
      addProDays?: number
      clearProExpiration?: boolean
      apoiadorOficial?: boolean
    },
  ): Promise<void> {
    updatingUserId.value = targetUserId
    error.value = null
    try {
      const { error: rpcError } = await supabase.rpc('admin_update_user_account', {
        p_target_user_id: targetUserId,
        p_plano: changes.plano ?? null,
        p_status: changes.status ?? null,
        p_is_admin: changes.isAdmin ?? null,
        p_add_pro_days: changes.addProDays ?? null,
        p_clear_pro_expiration: changes.clearProExpiration ?? false,
        p_apoiador_oficial:
          changes.apoiadorOficial !== undefined ? changes.apoiadorOficial : null,
      })

      if (rpcError) {
        throw rpcError
      }

      await fetchAdminData()
    } catch (err) {
      const msg = extractAdminErrorMessage(err, 'Não foi possível atualizar a conta selecionada.')
      error.value = msg
      throw new Error(msg)
    } finally {
      updatingUserId.value = null
    }
  }

  return {
    overview: readonly(overview),
    users: readonly(users),
    loading: readonly(loading),
    updatingUserId: readonly(updatingUserId),
    error: readonly(error),
    fetchAdminData,
    updateUserAccount,
  }
}

