import { describe, expect, it } from 'vitest'
import {
  ADMIN_NAV_ITEM,
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
  SUPPORT_NAV_ITEM,
  getMobileDrawerItems,
  isNavRouteActive,
} from '../app/utils/appNavigation'

describe('appNavigation (fonte única Mobile + Desktop)', () => {
  it('mantém rotas únicas por grupo sem duplicações e cobre todas as rotas principais e secundárias', () => {
    const primaryRoutes = PRIMARY_NAV_ITEMS.map((item) => item.to)
    const secondaryRoutes = SECONDARY_NAV_ITEMS.map((item) => item.to)

    expect(new Set(primaryRoutes).size).toBe(PRIMARY_NAV_ITEMS.length)
    expect(new Set(secondaryRoutes).size).toBe(SECONDARY_NAV_ITEMS.length)

    // Nenhuma rota sobreposta entre Principal e Secundário
    for (const route of primaryRoutes) {
      expect(secondaryRoutes).not.toContain(route)
    }

    // Mobile (BottomNav + Drawer) e Desktop (Sidebar) compartilham as mesmas rotas
    const drawerRoutes = getMobileDrawerItems().map((item) => item.to)
    expect(new Set(drawerRoutes).size).toBe(drawerRoutes.length)

    for (const route of secondaryRoutes) {
      expect(drawerRoutes).toContain(route)
    }
    expect(drawerRoutes).toContain('/')
    expect(drawerRoutes).toContain('/garagem')
    expect(primaryRoutes).toContain('/viagem')

    expect(SUPPORT_NAV_ITEM.to).toBe('/apoiar')
    expect(ADMIN_NAV_ITEM.to).toBe('/admin')
    expect(ADMIN_NAV_ITEM.adminOnly).toBe(true)
  })

  it('detecta rota ativa corretamente sem falsos positivos por prefixo parcial', () => {
    expect(isNavRouteActive('/', '/')).toBe(true)
    expect(isNavRouteActive('/garagem', '/')).toBe(false)

    expect(isNavRouteActive('/garagem', '/garagem')).toBe(true)
    expect(isNavRouteActive('/garagem/detalhes', '/garagem')).toBe(true)
    expect(isNavRouteActive('/garagem-extra', '/garagem')).toBe(false)

    expect(isNavRouteActive('/relatorios', '/relatorios')).toBe(true)
    expect(isNavRouteActive('/apoiar', '/apoiar')).toBe(true)
  })
})

