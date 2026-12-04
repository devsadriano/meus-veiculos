<script setup lang="ts">
import { Compass, MapPin } from 'lucide-vue-next'

const { activeVehicle } = useActiveVehicle()
</script>

<template>
  <div class="space-y-4">
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
      <div class="flex items-start justify-between gap-3">
        <div class="w-12 h-12 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
          <Compass class="w-6 h-6 text-cyan-400" />
        </div>
        <span class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold uppercase tracking-wide">
          Fase 2 — Em breve
        </span>
      </div>

      <div class="space-y-1.5">
        <h1 class="text-xl font-extrabold text-slate-50">
          Diário de Viagem
        </h1>
        <p class="text-sm text-slate-300 leading-relaxed">
          Roadbook de rotas, check-in rápido de paradas, checklists de preparação e vínculo automático de abastecimentos por viagem chegam na Fase 2.
        </p>
      </div>

      <div
        v-if="activeVehicle"
        class="rounded-xl bg-slate-950 border border-slate-800 p-3.5 flex items-center gap-3 text-xs text-slate-300"
      >
        <MapPin class="w-4 h-4 text-cyan-400 shrink-0" />
        <span>
          Veículo selecionado atualmente: <strong class="text-slate-100">{{ activeVehicle.apelido }}</strong>.
        </span>
      </div>

      <NuxtLink
        to="/"
        class="w-full min-h-13 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center transition"
      >
        Voltar para Abastecer
      </NuxtLink>
    </section>
  </div>
</template>

