export type AppNavIcon =
  | 'fuel'
  | 'map'
  | 'warehouse'
  | 'sparkles'
  | 'chart'
  | 'book'
  | 'user-cog'
  | 'heart'
  | 'shield'

export type AppNavTone = 'default' | 'amber' | 'emerald'

export interface AppNavItem {
  id: string
  label: string
  subtitle: string
  to: string
  icon: AppNavIcon
  tone?: AppNavTone
  adminOnly?: boolean
  soon?: boolean
}

/**
 * Fonte única de verdade para a navegação principal (BottomNav no Mobile e seção Principal na Sidebar do Desktop).
 * Qualquer nova tela principal adicionada aqui reflete automaticamente nos dois modos.
 */
export const PRIMARY_NAV_ITEMS: readonly AppNavItem[] = [
  {
    id: 'abastecer',
    label: 'Abastecer',
    subtitle: 'Painel e histórico',
    to: '/',
    icon: 'fuel',
  },
  {
    id: 'viagem',
    label: 'Viagem',
    subtitle: 'Roteiros, paradas e fotos',
    to: '/viagem',
    icon: 'map',
  },
  {
    id: 'garagem',
    label: 'Garagem',
    subtitle: 'Veículos, pneus e manutenção',
    to: '/garagem',
    icon: 'warehouse',
  },
] as const

/**
 * Ferramentas e gerenciamento de conta (AccountDrawer no Mobile e Sidebar no Desktop).
 */
export const SECONDARY_NAV_ITEMS: readonly AppNavItem[] = [
  {
    id: 'assistente',
    label: 'Assistente IA',
    subtitle: 'Pergunte e gere relatórios dos seus dados',
    to: '/assistente',
    icon: 'sparkles',
  },
  {
    id: 'relatorios',
    label: 'Relatórios & Gráficos',
    subtitle: 'Consumo, custos, autonomia e postos',
    to: '/relatorios',
    icon: 'chart',
  },
  {
    id: 'conta',
    label: 'Minha Conta',
    subtitle: 'Nome, e-mail, senha e plano',
    to: '/conta',
    icon: 'user-cog',
  },
  {
    id: 'manual',
    label: 'Manual de Uso',
    subtitle: 'Guia completo do app e PDF',
    to: '/manual',
    icon: 'book',
  },
] as const

export const SUPPORT_NAV_ITEM: AppNavItem = {
  id: 'apoiar',
  label: 'Apoiar o Projeto',
  subtitle: 'Mantenha a IA e o app evoluindo',
  to: '/apoiar',
  icon: 'heart',
  tone: 'amber',
}

export const ADMIN_NAV_ITEM: AppNavItem = {
  id: 'admin',
  label: 'Painel Admin',
  subtitle: 'Usuários, planos e uso de IA',
  to: '/admin',
  icon: 'shield',
  tone: 'emerald',
  adminOnly: true,
}

/**
 * Itens do menu lateral (AccountDrawer) no modo Mobile, construídos a partir da fonte única
 * preservando a ordem familiar do app na estrada.
 */
export function getMobileDrawerItems(): readonly AppNavItem[] {
  const garagem = PRIMARY_NAV_ITEMS.find((item) => item.id === 'garagem')
  const abastecer = PRIMARY_NAV_ITEMS.find((item) => item.id === 'abastecer')
  return [
    ...SECONDARY_NAV_ITEMS,
    ...(garagem ? [garagem] : []),
    ...(abastecer ? [abastecer] : []),
  ]
}

export function isNavRouteActive(currentPath: string, targetPath: string): boolean {
  if (targetPath === '/') {
    return currentPath === '/'
  }
  return currentPath === targetPath || currentPath.startsWith(`${targetPath}/`)
}

