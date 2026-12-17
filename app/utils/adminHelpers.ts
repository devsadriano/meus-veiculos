import type { UserPlan } from '~/composables/useUserProfile'

export interface AdminDailyAiPoint {
  day: string
  ocr: number
  assistente: number
  total: number
}

export interface AdminOverview {
  totalUsers: number
  activeUsers: number
  deactivatedUsers: number
  proUsers: number
  freeUsers: number
  adminUsers: number
  supportersCount?: number
  totalVehicles: number
  totalFuelEntries: number
  aiGlobal24h: number
  aiGlobalDailyLimit: number
  aiOcr24h: number
  aiAssistant24h: number
  ai7dTotal: number
  ai30dTotal: number
  aiOcr30d: number
  aiAssistant30d: number
  dailyAiSeries: AdminDailyAiPoint[]
}

export interface AdminUserRow {
  id: string
  email: string
  nome: string
  plano: UserPlan
  proAte?: string | null
  proExpired?: boolean
  apoiadorOficial?: boolean
  isAdmin: boolean
  status: 'ativa' | 'desativada'
  desativadaEm: string | null
  createdAt: string
  lastSignInAt: string | null
  emailConfirmedAt: string | null
  vehiclesCount: number
  entriesCount: number
  ocr24h: number
  assistant24h: number
  ai30d: number
}

export type AdminUserFilter = 'all' | 'active' | 'deactivated' | 'pro' | 'free' | 'admins'

export function filterAdminUsers(
  users: readonly AdminUserRow[],
  searchQuery: string,
  filter: AdminUserFilter,
): AdminUserRow[] {
  const q = searchQuery.trim().toLowerCase()

  return users.filter((user) => {
    if (filter === 'active' && user.status !== 'ativa') {
      return false
    }
    if (filter === 'deactivated' && user.status !== 'desativada') {
      return false
    }
    if (filter === 'pro' && user.plano !== 'pro') {
      return false
    }
    if (filter === 'free' && user.plano !== 'free') {
      return false
    }
    if (filter === 'admins' && !user.isAdmin) {
      return false
    }

    if (!q) {
      return true
    }

    return (
      user.nome.toLowerCase().includes(q) ||
      user.email.toLowerCase().includes(q) ||
      user.id.toLowerCase().includes(q)
    )
  })
}

export function computeQuotaUsagePercent(used: number, limit: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
    return 0
  }
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)))
}

export function formatAdminShortDay(isoDay: string): string {
  const parts = isoDay.split('-')
  if (parts.length !== 3) {
    return isoDay
  }
  return `${parts[2]}/${parts[1]}`
}

