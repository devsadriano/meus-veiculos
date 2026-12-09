import { describe, expect, it } from 'vitest'
import {
  computeQuotaUsagePercent,
  filterAdminUsers,
  formatAdminShortDay,
  type AdminUserRow,
} from '../app/utils/adminHelpers'

const sampleUsers: AdminUserRow[] = [
  {
    id: 'u1',
    email: 'adriano@exemplo.com',
    nome: 'Adriano Rocha',
    plano: 'pro',
    isAdmin: false,
    status: 'ativa',
    desativadaEm: null,
    createdAt: '2026-12-01T10:00:00Z',
    lastSignInAt: '2026-12-09T10:00:00Z',
    emailConfirmedAt: '2026-12-01T10:01:00Z',
    vehiclesCount: 1,
    entriesCount: 9,
    ocr24h: 1,
    assistant24h: 2,
    ai30d: 15,
  },
  {
    id: 'u2',
    email: 'admin@exemplo.com',
    nome: 'Admin Sistema',
    plano: 'pro',
    isAdmin: true,
    status: 'ativa',
    desativadaEm: null,
    createdAt: '2026-12-09T10:00:00Z',
    lastSignInAt: '2026-12-09T18:00:00Z',
    emailConfirmedAt: '2026-12-09T10:01:00Z',
    vehiclesCount: 0,
    entriesCount: 0,
    ocr24h: 0,
    assistant24h: 0,
    ai30d: 0,
  },
  {
    id: 'u3',
    email: 'carlos@exemplo.com',
    nome: 'Carlos Silva',
    plano: 'free',
    isAdmin: false,
    status: 'desativada',
    desativadaEm: '2026-12-08T10:00:00Z',
    createdAt: '2026-12-05T10:00:00Z',
    lastSignInAt: null,
    emailConfirmedAt: null,
    vehiclesCount: 2,
    entriesCount: 4,
    ocr24h: 0,
    assistant24h: 0,
    ai30d: 3,
  },
]

describe('filterAdminUsers', () => {
  it('filtra por status, plano e permissão admin', () => {
    expect(filterAdminUsers(sampleUsers, '', 'all')).toHaveLength(3)
    expect(filterAdminUsers(sampleUsers, '', 'active').map((u) => u.id)).toEqual(['u1', 'u2'])
    expect(filterAdminUsers(sampleUsers, '', 'deactivated').map((u) => u.id)).toEqual(['u3'])
    expect(filterAdminUsers(sampleUsers, '', 'pro').map((u) => u.id)).toEqual(['u1', 'u2'])
    expect(filterAdminUsers(sampleUsers, '', 'free').map((u) => u.id)).toEqual(['u3'])
    expect(filterAdminUsers(sampleUsers, '', 'admins').map((u) => u.id)).toEqual(['u2'])
  })

  it('filtra por texto em nome ou e-mail combinando com filtro ativo', () => {
    expect(filterAdminUsers(sampleUsers, 'adriano', 'all').map((u) => u.id)).toEqual(['u1'])
    expect(filterAdminUsers(sampleUsers, 'exemplo.com', 'deactivated').map((u) => u.id)).toEqual([
      'u3',
    ])
    expect(filterAdminUsers(sampleUsers, 'inexistente', 'all')).toEqual([])
  })
})

describe('computeQuotaUsagePercent', () => {
  it('calcula percentual limitado entre 0 e 100', () => {
    expect(computeQuotaUsagePercent(0, 250)).toBe(0)
    expect(computeQuotaUsagePercent(125, 250)).toBe(50)
    expect(computeQuotaUsagePercent(300, 250)).toBe(100)
    expect(computeQuotaUsagePercent(10, 0)).toBe(0)
  })
})

describe('formatAdminShortDay', () => {
  it('converte YYYY-MM-DD para DD/MM', () => {
    expect(formatAdminShortDay('2026-12-09')).toBe('09/12')
    expect(formatAdminShortDay('invalido')).toBe('invalido')
  })
})

