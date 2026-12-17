<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  HelpCircle,
  Info,
  LoaderCircle,
  Search,
  X,
} from 'lucide-vue-next'
import {
  USER_MANUAL_FAQS,
  USER_MANUAL_META,
  USER_MANUAL_SECTIONS,
  filterManualSections,
} from '~/utils/userManualContent'
import { downloadUserManualPdf } from '~/utils/userManualPdf'

const searchQuery = ref('')
const expandedIds = ref<string[]>([USER_MANUAL_SECTIONS[0]?.id ?? 'primeiros-passos'])
const openFaqIndexes = ref<number[]>([0])
const downloadingPdf = ref(false)
const pdfFeedback = ref<string | null>(null)
const pdfError = ref<string | null>(null)

const filteredSections = computed(() => filterManualSections(searchQuery.value))

const allExpanded = computed(() => {
  if (filteredSections.value.length === 0) {
    return false
  }
  return filteredSections.value.every((sec) => expandedIds.value.includes(sec.id))
})

function isExpanded(id: string): boolean {
  if (searchQuery.value.trim().length > 0) {
    return true
  }
  return expandedIds.value.includes(id)
}

function toggleSection(id: string) {
  if (expandedIds.value.includes(id)) {
    expandedIds.value = expandedIds.value.filter((item) => item !== id)
  } else {
    expandedIds.value = [...expandedIds.value, id]
  }
}

function toggleAllSections() {
  if (allExpanded.value) {
    expandedIds.value = []
  } else {
    expandedIds.value = filteredSections.value.map((sec) => sec.id)
  }
}

function jumpToSection(id: string) {
  if (!expandedIds.value.includes(id)) {
    expandedIds.value = [...expandedIds.value, id]
  }
  void nextTick(() => {
    const el = document.getElementById(`manual-sec-${id}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function toggleFaq(idx: number) {
  if (openFaqIndexes.value.includes(idx)) {
    openFaqIndexes.value = openFaqIndexes.value.filter((i) => i !== idx)
  } else {
    openFaqIndexes.value = [...openFaqIndexes.value, idx]
  }
}

async function handleDownloadPdf() {
  if (downloadingPdf.value) {
    return
  }
  downloadingPdf.value = true
  pdfFeedback.value = null
  pdfError.value = null
  try {
    await downloadUserManualPdf()
    pdfFeedback.value = `PDF "${USER_MANUAL_META.pdfFilename}" baixado com sucesso!`
  } catch (err) {
    pdfError.value =
      err instanceof Error ? err.message : 'Não foi possível gerar o PDF neste navegador.'
  } finally {
    downloadingPdf.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Cabeçalho -->
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-3 min-w-0">
        <NuxtLink
          to="/"
          class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
          aria-label="Voltar para Abastecer"
        >
          <ArrowLeft class="w-5 h-5" />
        </NuxtLink>
        <div class="min-w-0">
          <h1 class="text-xl font-extrabold text-slate-50 truncate">
            Manual de Uso
          </h1>
          <p class="text-xs text-slate-400 truncate">
            Guia completo do app · funciona offline
          </p>
        </div>
      </div>

      <button
        type="button"
        :disabled="downloadingPdf"
        class="min-h-12 px-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 shrink-0 transition disabled:opacity-50"
        @click="handleDownloadPdf"
      >
        <LoaderCircle v-if="downloadingPdf" class="w-4 h-4 animate-spin" />
        <Download v-else class="w-4 h-4" />
        <span>{{ downloadingPdf ? 'Gerando...' : 'Baixar PDF' }}</span>
      </button>
    </div>

    <!-- Feedback de PDF -->
    <div
      v-if="pdfFeedback"
      class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2"
    >
      <span class="flex items-center gap-2">
        <CheckCircle2 class="w-4 h-4 text-emerald-300 shrink-0" />
        {{ pdfFeedback }}
      </span>
      <button type="button" class="text-emerald-300 p-1" @click="pdfFeedback = null">
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div
      v-if="pdfError"
      class="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2"
      role="alert"
    >
      <AlertTriangle class="w-4 h-4 text-red-300 shrink-0" />
      <span>{{ pdfError }}</span>
    </div>

    <!-- Layout 2 colunas no Desktop (Sumário/Busca sticky à esquerda + Capítulos à direita) -->
    <div class="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
      <div class="space-y-3 lg:col-span-4 lg:sticky lg:top-20">
        <!-- Card introdutório -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <BookOpen class="w-5 h-5 text-cyan-400" />
            </div>
            <div class="space-y-1">
              <h2 class="text-sm font-extrabold text-slate-50">
                Tudo o que você pode fazer no Meus Veículos
              </h2>
              <p class="text-xs text-slate-300 leading-relaxed">
                Consulte qualquer recurso ao lado na hora que precisar — inclusive sem internet — ou baixe o manual completo em PDF para guardar e compartilhar.
              </p>
            </div>
          </div>
        </section>

        <!-- Busca rápida -->
        <div class="relative">
          <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Buscar no manual (ex.: calibragem, iPhone, offline, óleo...)"
            class="w-full min-h-12 pl-10 pr-10 rounded-xl bg-slate-900 border border-slate-700 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-100"
            aria-label="Limpar busca"
            @click="searchQuery = ''"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Sumário rápido em chips (Mobile) -->
        <div v-if="!searchQuery.trim()" class="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="sec in USER_MANUAL_SECTIONS"
            :key="sec.id"
            type="button"
            class="min-h-9 px-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-400/50 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 transition"
            @click="jumpToSection(sec.id)"
          >
            <span class="text-cyan-400 mr-1">{{ sec.number }}.</span>{{ sec.shortTitle }}
          </button>
        </div>

        <!-- Sumário vertical fixo (Desktop) -->
        <nav
          v-if="!searchQuery.trim()"
          class="hidden lg:flex lg:flex-col gap-1 rounded-2xl bg-slate-900 border border-slate-800 p-3 max-h-[calc(100dvh-22rem)] overflow-y-auto"
          aria-label="Sumário do manual"
        >
          <p class="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Capítulos
          </p>
          <button
            v-for="sec in USER_MANUAL_SECTIONS"
            :key="sec.id"
            type="button"
            class="min-h-9 px-2.5 py-1.5 rounded-xl text-left text-xs font-semibold transition flex items-center gap-2"
            :class="
              isExpanded(sec.id)
                ? 'bg-cyan-500/10 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
            "
            @click="jumpToSection(sec.id)"
          >
            <span class="text-cyan-400 font-extrabold tabular-nums shrink-0">{{ sec.number }}.</span>
            <span class="truncate">{{ sec.shortTitle }}</span>
          </button>
        </nav>
      </div>

      <div class="space-y-3 lg:col-span-8">

    <!-- Controle expandir/recolher -->
    <div class="flex items-center justify-between px-1">
      <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
        {{
          searchQuery.trim()
            ? `${filteredSections.length} capítulo(s) encontrado(s)`
            : `${USER_MANUAL_SECTIONS.length} capítulos`
        }}
      </span>
      <button
        v-if="!searchQuery.trim() && filteredSections.length > 0"
        type="button"
        class="text-xs font-bold text-cyan-400 hover:text-cyan-300"
        @click="toggleAllSections"
      >
        {{ allExpanded ? 'Recolher todos' : 'Expandir todos' }}
      </button>
    </div>

    <!-- Sem resultado -->
    <div
      v-if="filteredSections.length === 0"
      class="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-2"
    >
      <p class="text-sm font-bold text-slate-200">Nenhum tópico encontrado para "{{ searchQuery }}"</p>
      <button
        type="button"
        class="min-h-10 px-4 rounded-xl bg-slate-800 text-cyan-300 text-xs font-bold"
        @click="searchQuery = ''"
      >
        Mostrar todos os capítulos
      </button>
    </div>

    <!-- Lista de capítulos -->
    <section v-else class="space-y-3">
      <article
        v-for="sec in filteredSections"
        :id="`manual-sec-${sec.id}`"
        :key="sec.id"
        class="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden scroll-mt-20"
      >
        <button
          type="button"
          class="w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-slate-800/40 transition"
          :aria-expanded="isExpanded(sec.id)"
          @click="toggleSection(sec.id)"
        >
          <div class="flex items-start gap-3 min-w-0">
            <span class="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              {{ sec.number }}
            </span>
            <div class="min-w-0 space-y-1">
              <h3 class="text-sm font-extrabold text-slate-50 leading-snug">
                {{ sec.title }}
              </h3>
              <p class="text-xs text-slate-400 leading-relaxed">
                {{ sec.summary }}
              </p>
            </div>
          </div>

          <component
            :is="isExpanded(sec.id) ? ChevronUp : ChevronDown"
            class="w-4 h-4 text-slate-400 shrink-0 mt-1"
          />
        </button>

        <div v-if="isExpanded(sec.id)" class="px-4 pb-4 pt-1 space-y-3 border-t border-slate-800/80">
          <ol class="space-y-2.5 pt-2">
            <li
              v-for="(step, idx) in sec.steps"
              :key="step.title"
              class="rounded-xl bg-slate-950 border border-slate-800/90 p-3 space-y-1"
            >
              <p class="text-xs font-extrabold text-cyan-300">
                {{ sec.number }}.{{ idx + 1 }} · {{ step.title }}
              </p>
              <p class="text-xs text-slate-300 leading-relaxed">
                {{ step.description }}
              </p>
            </li>
          </ol>

          <div
            v-for="(tip, tipIdx) in sec.tips"
            :key="tipIdx"
            class="rounded-xl border p-3 flex items-start gap-2.5 text-xs leading-relaxed"
            :class="
              tip.variant === 'warning'
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                : 'bg-cyan-500/10 border-cyan-500/35 text-cyan-200'
            "
          >
            <AlertTriangle
              v-if="tip.variant === 'warning'"
              class="w-4 h-4 text-amber-300 shrink-0 mt-0.5"
            />
            <Info v-else class="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
            <span>{{ tip.text }}</span>
          </div>
        </div>
      </article>
    </section>

    <!-- FAQ -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div class="flex items-center gap-2">
        <HelpCircle class="w-5 h-5 text-cyan-400 shrink-0" />
        <h2 class="text-sm font-extrabold uppercase tracking-wider text-slate-200">
          Perguntas Frequentes (FAQ)
        </h2>
      </div>

      <div class="space-y-2">
        <div
          v-for="(faq, idx) in USER_MANUAL_FAQS"
          :key="faq.question"
          class="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden"
        >
          <button
            type="button"
            class="w-full p-3 text-left flex items-center justify-between gap-2 text-xs font-extrabold text-slate-100"
            :aria-expanded="openFaqIndexes.includes(idx)"
            @click="toggleFaq(idx)"
          >
            <span>{{ faq.question }}</span>
            <component
              :is="openFaqIndexes.includes(idx) ? ChevronUp : ChevronDown"
              class="w-4 h-4 text-slate-400 shrink-0"
            />
          </button>
          <p
            v-if="openFaqIndexes.includes(idx)"
            class="px-3 pb-3 text-xs text-slate-300 leading-relaxed border-t border-slate-800/70 pt-2"
          >
            {{ faq.answer }}
          </p>
        </div>
      </div>
    </section>

    <!-- CTA final PDF -->
    <button
      type="button"
      :disabled="downloadingPdf"
      class="w-full min-h-13 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
      @click="handleDownloadPdf"
    >
      <LoaderCircle v-if="downloadingPdf" class="w-4 h-4 animate-spin" />
      <Download v-else class="w-4 h-4" />
      {{ downloadingPdf ? 'Gerando PDF...' : 'Baixar Manual Completo em PDF' }}
    </button>
      </div>
    </div>
  </div>
</template>

