import type { Component } from 'vue'
import {
  BarChart3,
  BookOpen,
  Fuel,
  Heart,
  Map,
  ShieldCheck,
  Sparkles,
  UserCog,
  Warehouse,
} from 'lucide-vue-next'
import type { AppNavIcon } from '~/utils/appNavigation'

export const APP_NAV_ICON_MAP: Record<AppNavIcon, Component> = {
  fuel: Fuel,
  map: Map,
  warehouse: Warehouse,
  sparkles: Sparkles,
  chart: BarChart3,
  book: BookOpen,
  'user-cog': UserCog,
  heart: Heart,
  shield: ShieldCheck,
}

