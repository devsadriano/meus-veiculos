<script setup lang="ts">
import { APP_NAV_ICON_MAP } from '~/utils/appNavIcons'
import { PRIMARY_NAV_ITEMS, isNavRouteActive } from '~/utils/appNavigation'

const route = useRoute()

function isActive(path: string): boolean {
  return isNavRouteActive(route.path, path)
}
</script>

<template>
  <nav
    class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur border-t border-slate-800 pb-safe"
    aria-label="Navegação principal"
  >
    <div class="w-full max-w-lg mx-auto grid grid-cols-3">
      <NuxtLink
        v-for="tab in PRIMARY_NAV_ITEMS"
        :key="tab.to"
        :to="tab.to"
        class="relative min-h-14.5 py-1.5 flex flex-col items-center justify-center gap-0.5 text-xs font-semibold transition"
        :class="isActive(tab.to) ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'"
      >
        <span
          v-if="isActive(tab.to)"
          class="absolute top-0 inset-x-6 h-0.5 rounded-full bg-cyan-400"
        />
        <div class="relative flex items-center justify-center">
          <component :is="APP_NAV_ICON_MAP[tab.icon]" class="w-5 h-5" />
          <span
            v-if="tab.soon"
            class="ml-1 px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[9px] font-bold uppercase tracking-wide"
          >
            Em breve
          </span>
        </div>
        <span>{{ tab.label }}</span>
      </NuxtLink>
    </div>
  </nav>
</template>

