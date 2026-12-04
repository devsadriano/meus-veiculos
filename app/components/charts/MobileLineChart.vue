<script setup lang="ts">
import type { AnalyticsLinePoint } from '~/utils/fuelAnalytics'

const props = withDefaults(
  defineProps<{
    title: string
    unit: string
    points: AnalyticsLinePoint[]
    average?: number | null
    accent?: 'cyan' | 'amber' | 'emerald'
    decimals?: number
    prefix?: string
    badgeText?: string | null
    emptyText?: string
  }>(),
  {
    average: null,
    accent: 'cyan',
    decimals: 2,
    prefix: '',
    badgeText: null,
    emptyText: 'Registre pelo menos 2 abastecimentos válidos para visualizar a evolução.',
  },
)

const gradientId = useId()
const selectedIndex = ref(0)

watch(
  () => props.points.length,
  (len) => {
    selectedIndex.value = len > 0 ? len - 1 : 0
  },
  { immediate: true },
)

const selectedPoint = computed<AnalyticsLinePoint | null>(() => {
  if (props.points.length === 0) {
    return null
  }
  const idx = Math.min(Math.max(0, selectedIndex.value), props.points.length - 1)
  return props.points[idx] ?? null
})

const palette = computed(() => {
  if (props.accent === 'amber') {
    return {
      stroke: '#fbbf24',
      fillTop: 'rgba(251, 191, 36, 0.28)',
      textClass: 'text-amber-300',
    }
  }
  if (props.accent === 'emerald') {
    return {
      stroke: '#34d399',
      fillTop: 'rgba(52, 211, 153, 0.28)',
      textClass: 'text-emerald-300',
    }
  }
  return {
    stroke: '#22d3ee',
    fillTop: 'rgba(34, 211, 238, 0.28)',
    textClass: 'text-cyan-300',
  }
})

const SVG_W = 360
const SVG_H = 176
const PAD_X = 16
const PAD_TOP = 16
const PAD_BOTTOM = 28

const chartGeometry = computed(() => {
  const pts = props.points
  if (pts.length === 0) {
    return null
  }

  const values = pts.map((p) => p.value)
  if (props.average !== null && props.average !== undefined && Number.isFinite(props.average)) {
    values.push(props.average)
  }

  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const spread = rawMax - rawMin
  const padVal = spread > 0 ? spread * 0.18 : Math.max(Math.abs(rawMax) * 0.1, 0.5)
  const minVal = rawMin - padVal
  const maxVal = rawMax + padVal
  const range = maxVal - minVal || 1

  const usableW = SVG_W - PAD_X * 2
  const usableH = SVG_H - PAD_TOP - PAD_BOTTOM

  const mapY = (val: number) => PAD_TOP + usableH - ((val - minVal) / range) * usableH
  const mapX = (idx: number) => {
    if (pts.length === 1) {
      return SVG_W / 2
    }
    return PAD_X + (idx / (pts.length - 1)) * usableW
  }

  const coords = pts.map((point, idx) => ({
    x: mapX(idx),
    y: mapY(point.value),
    point,
    idx,
  }))

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ')

  const baselineY = PAD_TOP + usableH
  const firstCoord = coords[0]
  const lastCoord = coords[coords.length - 1]
  const areaPath =
    firstCoord && lastCoord && coords.length >= 2
      ? `${linePath} L ${lastCoord.x.toFixed(1)} ${baselineY.toFixed(1)} L ${firstCoord.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : ''

  const avgY =
    props.average !== null && props.average !== undefined && Number.isFinite(props.average)
      ? mapY(props.average)
      : null

  const hitWidth = pts.length > 1 ? usableW / (pts.length - 1) : usableW

  const visibleLabelIndices = new Set<number>()
  if (pts.length <= 4) {
    pts.forEach((_, i) => visibleLabelIndices.add(i))
  } else {
    visibleLabelIndices.add(0)
    visibleLabelIndices.add(Math.floor((pts.length - 1) / 2))
    visibleLabelIndices.add(pts.length - 1)
  }

  return {
    coords,
    linePath,
    areaPath,
    avgY,
    baselineY,
    hitWidth,
    visibleLabelIndices,
  }
})

function formatValue(val: number): string {
  return `${props.prefix}${val.toFixed(props.decimals).replace('.', ',')}`
}

function pointColor(highlight: AnalyticsLinePoint['highlight']): string {
  if (highlight === 'best') {
    return '#34d399'
  }
  if (highlight === 'worst' || highlight === 'consolidated') {
    return '#fbbf24'
  }
  return palette.value.stroke
}
</script>

<template>
  <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <div class="flex items-start justify-between gap-2">
      <div>
        <h3 class="text-sm font-bold text-slate-100">
          {{ title }}
        </h3>
        <p v-if="average !== null && average !== undefined" class="text-[11px] text-slate-400 tabular-nums">
          Média no período: {{ formatValue(average) }} {{ unit }}
        </p>
      </div>

      <span
        v-if="badgeText"
        class="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 tabular-nums shrink-0"
      >
        {{ badgeText }}
      </span>
    </div>

    <div
      v-if="points.length < 2 || !chartGeometry"
      class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-400 text-center"
    >
      {{ emptyText }}
    </div>

    <template v-else>
      <!-- Cabeçalho de inspeção fixo no topo (ideal para toque no celular) -->
      <div
        v-if="selectedPoint"
        class="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 flex items-center justify-between gap-3"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-200 tabular-nums">
              {{ selectedPoint.fullDate }}
            </span>
            <span
              v-if="selectedPoint.highlight === 'best'"
              class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold"
            >
              Melhor
            </span>
            <span
              v-else-if="selectedPoint.highlight === 'consolidated'"
              class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold"
            >
              Consolidado
            </span>
          </div>
          <p class="text-[11px] text-slate-400 truncate mt-0.5">
            {{ selectedPoint.subtitle }}
          </p>
        </div>

        <div class="text-right shrink-0">
          <span class="text-lg font-extrabold tabular-nums" :class="palette.textClass">
            {{ formatValue(selectedPoint.value) }}
          </span>
          <span class="block text-[10px] text-slate-400 uppercase font-semibold">
            {{ unit }}
          </span>
        </div>
      </div>

      <!-- Gráfico SVG responsivo -->
      <svg
        :viewBox="`0 0 ${SVG_W} ${SVG_H}`"
        class="w-full h-44 select-none overflow-visible"
        role="img"
        :aria-label="title"
      >
        <defs>
          <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" :stop-color="palette.fillTop" />
            <stop offset="100%" stop-color="rgba(2, 6, 23, 0)" />
          </linearGradient>
        </defs>

        <!-- Linha base -->
        <line
          :x1="PAD_X"
          :y1="chartGeometry.baselineY"
          :x2="SVG_W - PAD_X"
          :y2="chartGeometry.baselineY"
          stroke="#1e293b"
          stroke-width="1"
        />

        <!-- Linha de média tracejada -->
        <g v-if="chartGeometry.avgY !== null">
          <line
            :x1="PAD_X"
            :y1="chartGeometry.avgY"
            :x2="SVG_W - PAD_X"
            :y2="chartGeometry.avgY"
            stroke="#64748b"
            stroke-width="1"
            stroke-dasharray="4 4"
          />
        </g>

        <!-- Área preenchida -->
        <path
          v-if="chartGeometry.areaPath"
          :d="chartGeometry.areaPath"
          :fill="`url(#${gradientId})`"
        />

        <!-- Linha principal -->
        <path
          :d="chartGeometry.linePath"
          fill="none"
          :stroke="palette.stroke"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <!-- Guia vertical do ponto selecionado -->
        <line
          v-if="chartGeometry.coords[selectedIndex]"
          :x1="chartGeometry.coords[selectedIndex]!.x"
          :y1="PAD_TOP"
          :x2="chartGeometry.coords[selectedIndex]!.x"
          :y2="chartGeometry.baselineY"
          stroke="#334155"
          stroke-width="1"
          stroke-dasharray="3 3"
        />

        <!-- Pontos e áreas de toque -->
        <g v-for="c in chartGeometry.coords" :key="c.point.id">
          <circle
            v-if="c.idx === selectedIndex"
            :cx="c.x"
            :cy="c.y"
            r="9"
            :fill="pointColor(c.point.highlight)"
            fill-opacity="0.22"
          />
          <circle
            :cx="c.x"
            :cy="c.y"
            :r="c.idx === selectedIndex ? 5 : 3.5"
            :fill="pointColor(c.point.highlight)"
            stroke="#020617"
            stroke-width="1.5"
          />

          <text
            v-if="chartGeometry.visibleLabelIndices.has(c.idx)"
            :x="c.x"
            :y="SVG_H - 6"
            text-anchor="middle"
            fill="#94a3b8"
            font-size="10"
            font-weight="600"
          >
            {{ c.point.label }}
          </text>

          <!-- Alvo de toque largo -->
          <rect
            :x="c.x - chartGeometry.hitWidth / 2"
            y="0"
            :width="chartGeometry.hitWidth"
            :height="SVG_H"
            fill="transparent"
            class="cursor-pointer"
            @click="selectedIndex = c.idx"
          />
        </g>
      </svg>

      <p class="text-[11px] text-slate-500 text-center">
        Toque nos pontos do gráfico para inspecionar cada abastecimento
      </p>
    </template>
  </section>
</template>

