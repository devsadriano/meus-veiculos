<script setup lang="ts">
import { Award, ChevronRight, LogOut, User, X } from 'lucide-vue-next'
import { APP_NAV_ICON_MAP } from '~/utils/appNavIcons'
import {
  ADMIN_NAV_ITEM,
  SUPPORT_NAV_ITEM,
  getMobileDrawerItems,
  isNavRouteActive,
} from '~/utils/appNavigation'

const isOpen = defineModel<boolean>({ required: true })

const user = useSupabaseUser()
const route = useRoute()
const { displayName, isAdmin, apoiadorOficial, signOutAccount } = useUserProfile()

const signingOut = ref(false)
const navItems = getMobileDrawerItems()

async function navigateAndClose(path: string) {
  isOpen.value = false
  await navigateTo(path)
}

async function handleSignOut() {
  signingOut.value = true
  try {
    isOpen.value = false
    await signOutAccount('/login')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Menu principal"
    >
      <div
        class="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
        @click="isOpen = false"
      />

      <aside class="relative w-76 max-w-[85vw] h-full bg-slate-900 border-l border-slate-800 flex flex-col pt-safe pb-safe shadow-2xl">
        <!-- Cabeçalho do usuário -->
        <div class="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <User class="w-5 h-5 text-cyan-400" />
            </div>
            <div class="min-w-0">
              <p class="font-bold text-base text-slate-50 truncate">
                {{ displayName }}
              </p>
              <p class="text-xs text-slate-400 truncate">
                {{ user?.email ?? 'Conta conectada' }}
              </p>
              <span
                v-if="apoiadorOficial"
                class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/50 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider"
              >
                <Award class="w-3 h-3" />
                Apoiador Oficial
              </span>
            </div>
          </div>

          <button
            type="button"
            class="min-h-12 min-w-12 rounded-xl bg-slate-800 text-slate-300 hover:text-slate-50 flex items-center justify-center shrink-0"
            aria-label="Fechar menu"
            @click="isOpen = false"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Links de navegação -->
        <nav class="flex-1 p-3 space-y-2 overflow-y-auto" aria-label="Menu da conta">
          <button
            v-if="isAdmin"
            type="button"
            class="w-full min-h-14 px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 text-left"
            :class="
              isNavRouteActive(route.path, ADMIN_NAV_ITEM.to)
                ? 'bg-emerald-500/15 border-emerald-400/70 text-slate-50'
                : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-100 hover:border-emerald-400/70'
            "
            @click="navigateAndClose(ADMIN_NAV_ITEM.to)"
          >
            <div class="flex items-center gap-3 min-w-0">
              <component :is="APP_NAV_ICON_MAP[ADMIN_NAV_ITEM.icon]" class="w-5 h-5 shrink-0 text-emerald-400" />
              <div class="min-w-0">
                <span class="block font-bold text-sm truncate">{{ ADMIN_NAV_ITEM.label }}</span>
                <span class="block text-[11px] text-emerald-300/80 truncate">{{ ADMIN_NAV_ITEM.subtitle }}</span>
              </div>
            </div>
            <ChevronRight class="w-4 h-4 text-emerald-400 shrink-0" />
          </button>

          <button
            type="button"
            class="w-full min-h-14 px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 text-left"
            :class="
              isNavRouteActive(route.path, SUPPORT_NAV_ITEM.to)
                ? 'bg-amber-500/15 border-amber-400/70 text-slate-50'
                : 'bg-amber-500/10 border-amber-500/35 text-amber-100 hover:border-amber-400/70'
            "
            @click="navigateAndClose(SUPPORT_NAV_ITEM.to)"
          >
            <div class="flex items-center gap-3 min-w-0">
              <component :is="APP_NAV_ICON_MAP[SUPPORT_NAV_ITEM.icon]" class="w-5 h-5 shrink-0 text-amber-300" />
              <div class="min-w-0">
                <span class="block font-bold text-sm truncate">{{ SUPPORT_NAV_ITEM.label }}</span>
                <span class="block text-[11px] text-amber-200/80 truncate">{{ SUPPORT_NAV_ITEM.subtitle }}</span>
              </div>
            </div>
            <ChevronRight class="w-4 h-4 text-amber-300 shrink-0" />
          </button>

          <button
            v-for="item in navItems"
            :key="item.to"
            type="button"
            class="w-full min-h-14 px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 text-left"
            :class="
              isNavRouteActive(route.path, item.to)
                ? 'bg-cyan-500/10 border-cyan-400/70 text-slate-50'
                : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600'
            "
            @click="navigateAndClose(item.to)"
          >
            <div class="flex items-center gap-3 min-w-0">
              <component
                :is="APP_NAV_ICON_MAP[item.icon]"
                class="w-5 h-5 shrink-0"
                :class="isNavRouteActive(route.path, item.to) ? 'text-cyan-400' : 'text-slate-400'"
              />
              <div class="min-w-0">
                <span class="block font-bold text-sm truncate">{{ item.label }}</span>
                <span class="block text-[11px] text-slate-400 truncate">{{ item.subtitle }}</span>
              </div>
            </div>
            <ChevronRight class="w-4 h-4 text-slate-500 shrink-0" />
          </button>
        </nav>

        <!-- Rodapé fixo: Logoff -->
        <div class="p-4 border-t border-slate-800">
          <button
            type="button"
            :disabled="signingOut"
            class="w-full min-h-12 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
            @click="handleSignOut"
          >
            <LogOut class="w-4 h-4" />
            {{ signingOut ? 'Saindo...' : 'Sair da conta (Logoff)' }}
          </button>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

