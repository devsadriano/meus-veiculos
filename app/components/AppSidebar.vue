<script setup lang="ts">
import { Award, Fuel, LogOut, User } from 'lucide-vue-next'
import { APP_NAV_ICON_MAP } from '~/utils/appNavIcons'
import {
  ADMIN_NAV_ITEM,
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
  SUPPORT_NAV_ITEM,
  isNavRouteActive,
} from '~/utils/appNavigation'

const route = useRoute()
const user = useSupabaseUser()
const {
  displayName,
  effectivePlan,
  isAdmin,
  apoiadorOficial,
  signOutAccount,
} = useUserProfile()

const signingOut = ref(false)

async function handleSignOut() {
  signingOut.value = true
  try {
    await signOutAccount('/login')
  } finally {
    signingOut.value = false
  }
}
</script>

<template>
  <aside
    class="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 shrink-0 sticky top-0 h-dvh border-r border-slate-800 bg-slate-900/75 backdrop-blur z-20"
    aria-label="Navegação lateral"
  >
    <!-- Marca -->
    <div class="px-4 py-4 border-b border-slate-800">
      <NuxtLink to="/" class="flex items-center gap-3 group">
        <div class="w-10 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center shrink-0 group-hover:border-cyan-300 transition">
          <Fuel class="w-5 h-5 text-cyan-400" />
        </div>
        <div class="min-w-0">
          <p class="text-base font-extrabold text-slate-50 tracking-tight truncate">
            Meus Veículos
          </p>
          <p class="text-[11px] font-medium text-slate-400 truncate">
            Diário de Bordo · Estrada &amp; Desktop
          </p>
        </div>
      </NuxtLink>
    </div>

    <!-- Cartão compacto do usuário -->
    <div class="px-4 py-3 border-b border-slate-800/80 space-y-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
          <User class="w-4 h-4 text-cyan-400" />
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-bold text-slate-100 truncate">
            {{ displayName }}
          </p>
          <p class="text-[11px] text-slate-400 truncate">
            {{ user?.email ?? 'Conta conectada' }}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <span
          class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider"
          :class="
            effectivePlan === 'pro'
              ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
              : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
          "
        >
          {{ effectivePlan === 'pro' ? 'Plano Pro' : 'Plano Grátis' }}
        </span>

        <span
          v-if="apoiadorOficial"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/50 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider"
        >
          <Award class="w-3 h-3" />
          Apoiador Oficial
        </span>
      </div>
    </div>

    <!-- Navegação compartilhada com o Mobile -->
    <nav class="flex-1 overflow-y-auto px-3 py-3 space-y-5" aria-label="Menu Desktop">
      <div class="space-y-1">
        <p class="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          Principal
        </p>
        <NuxtLink
          v-for="item in PRIMARY_NAV_ITEMS"
          :key="item.id"
          :to="item.to"
          class="min-h-11 px-3 py-2 rounded-xl border transition flex items-center gap-3"
          :class="
            isNavRouteActive(route.path, item.to)
              ? 'bg-cyan-500/15 border-cyan-400/70 text-slate-50 font-extrabold'
              : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-50 font-semibold'
          "
        >
          <component
            :is="APP_NAV_ICON_MAP[item.icon]"
            class="w-4.5 h-4.5 shrink-0"
            :class="isNavRouteActive(route.path, item.to) ? 'text-cyan-400' : 'text-slate-400'"
          />
          <div class="min-w-0">
            <span class="block text-sm truncate">{{ item.label }}</span>
          </div>
        </NuxtLink>
      </div>

      <div class="space-y-1">
        <p class="px-2.5 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          Ferramentas &amp; Conta
        </p>
        <NuxtLink
          v-for="item in SECONDARY_NAV_ITEMS"
          :key="item.id"
          :to="item.to"
          class="min-h-11 px-3 py-2 rounded-xl border transition flex items-center gap-3"
          :class="
            isNavRouteActive(route.path, item.to)
              ? 'bg-cyan-500/15 border-cyan-400/70 text-slate-50 font-extrabold'
              : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-slate-50 font-semibold'
          "
        >
          <component
            :is="APP_NAV_ICON_MAP[item.icon]"
            class="w-4.5 h-4.5 shrink-0"
            :class="isNavRouteActive(route.path, item.to) ? 'text-cyan-400' : 'text-slate-400'"
          />
          <div class="min-w-0">
            <span class="block text-sm truncate">{{ item.label }}</span>
          </div>
        </NuxtLink>
      </div>

      <div class="space-y-1.5 pt-1">
        <NuxtLink
          :to="SUPPORT_NAV_ITEM.to"
          class="min-h-11 px-3 py-2 rounded-xl border transition flex items-center gap-3"
          :class="
            isNavRouteActive(route.path, SUPPORT_NAV_ITEM.to)
              ? 'bg-amber-500/20 border-amber-400 text-amber-100 font-extrabold'
              : 'bg-amber-500/10 border-amber-500/35 text-amber-200 hover:border-amber-400/70 font-bold'
          "
        >
          <component :is="APP_NAV_ICON_MAP[SUPPORT_NAV_ITEM.icon]" class="w-4.5 h-4.5 shrink-0 text-amber-300" />
          <div class="min-w-0">
            <span class="block text-sm truncate">{{ SUPPORT_NAV_ITEM.label }}</span>
          </div>
        </NuxtLink>

        <NuxtLink
          v-if="isAdmin"
          :to="ADMIN_NAV_ITEM.to"
          class="min-h-11 px-3 py-2 rounded-xl border transition flex items-center gap-3"
          :class="
            isNavRouteActive(route.path, ADMIN_NAV_ITEM.to)
              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 font-extrabold'
              : 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200 hover:border-emerald-400/70 font-bold'
          "
        >
          <component :is="APP_NAV_ICON_MAP[ADMIN_NAV_ITEM.icon]" class="w-4.5 h-4.5 shrink-0 text-emerald-400" />
          <div class="min-w-0">
            <span class="block text-sm truncate">{{ ADMIN_NAV_ITEM.label }}</span>
          </div>
        </NuxtLink>
      </div>
    </nav>

    <!-- Rodapé fixo: Logoff -->
    <div class="p-3 border-t border-slate-800">
      <button
        type="button"
        :disabled="signingOut"
        class="w-full min-h-11 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50"
        @click="handleSignOut"
      >
        <LogOut class="w-4 h-4" />
        {{ signingOut ? 'Saindo...' : 'Sair da conta (Logoff)' }}
      </button>
    </div>
  </aside>
</template>

