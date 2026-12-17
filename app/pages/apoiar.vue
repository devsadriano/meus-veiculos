<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Heart,
  MessageCircle,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-vue-next'
import {
  SUPPORT_TIERS,
  buildPixPayload,
  buildSupportWhatsappUrl,
  computeProDaysRemaining,
  formatBrlCurrencyInput,
  type SupportTier,
} from '~/utils/pixPayload'

const config = useRuntimeConfig()
const user = useSupabaseUser()
const {
  displayName,
  effectivePlan,
  proAte,
  proExpired,
  apoiadorOficial,
  fetchProfile,
  fetchAiQuota,
} = useUserProfile()

const selectedTierId = ref<string>('oficial')
const customAmountStr = ref('25,00')
const customAmountValue = ref<number>(25)
const qrDataUrl = ref<string | null>(null)
const qrError = ref<string | null>(null)
const copiedPix = ref(false)

onMounted(async () => {
  await Promise.all([fetchProfile(), fetchAiQuota()])
})

const pixKey = computed(() => String(config.public?.pixKey || '').trim())
const pixName = computed(() => String(config.public?.pixName || 'MEUS VEICULOS').trim())
const pixCity = computed(() => String(config.public?.pixCity || 'BRASIL').trim())
const pixTxid = computed(() => String(config.public?.pixTxid || 'MEUSVEICULOS').trim())
const supportWhatsapp = computed(() => String(config.public?.supportWhatsapp || '').trim())

const selectedTier = computed<SupportTier | null>(
  () => SUPPORT_TIERS.find((t) => t.id === selectedTierId.value) ?? null,
)

const effectiveAmount = computed<number>(() => {
  if (selectedTier.value) {
    return selectedTier.value.amount
  }
  return customAmountValue.value >= 2 ? customAmountValue.value : 0
})

function handleCustomAmountInput(event: Event) {
  const target = event.target as HTMLInputElement | null
  if (!target) {
    return
  }
  const next = formatBrlCurrencyInput(target.value)
  customAmountStr.value = next.formatted
  customAmountValue.value = next.amount
  target.value = next.formatted
}

const activeLabel = computed(() => {
  if (selectedTier.value) {
    return selectedTier.value.title
  }
  return 'Contribuição Livre'
})

const pixCode = computed(() => {
  if (!pixKey.value || effectiveAmount.value < 2) {
    return ''
  }
  return buildPixPayload({
    pixKey: pixKey.value,
    merchantName: pixName.value,
    merchantCity: pixCity.value,
    amount: effectiveAmount.value,
    txid: pixTxid.value,
  })
})

watch(
  pixCode,
  async (code) => {
    copiedPix.value = false
    qrError.value = null
    if (!import.meta.client || !code) {
      qrDataUrl.value = null
      return
    }
    try {
      const QRCode = await import('qrcode')
      qrDataUrl.value = await QRCode.toDataURL(code, {
        width: 240,
        margin: 2,
        color: {
          dark: '#020617',
          light: '#ffffff',
        },
      })
    } catch {
      qrDataUrl.value = null
      qrError.value = 'Não foi possível renderizar o QR Code, mas você pode usar o Pix Copia e Cola abaixo.'
    }
  },
  { immediate: true },
)

const whatsappUrl = computed(() => {
  if (!supportWhatsapp.value || effectiveAmount.value < 2) {
    return null
  }
  return buildSupportWhatsappUrl({
    phone: supportWhatsapp.value,
    userName: displayName.value,
    userEmail: user.value?.email ?? null,
    amount: effectiveAmount.value,
    tierTitle: activeLabel.value,
  })
})

const proDaysRemaining = computed(() => computeProDaysRemaining(proAte.value))

const proAteFormatted = computed(() => {
  if (!proAte.value) {
    return null
  }
  const date = new Date(proAte.value)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(date)
})

async function handleCopyPix() {
  if (!pixCode.value || !import.meta.client) {
    return
  }
  try {
    await navigator.clipboard.writeText(pixCode.value)
    copiedPix.value = true
    setTimeout(() => {
      copiedPix.value = false
    }, 3000)
  } catch {
    copiedPix.value = false
  }
}

const brlCurrencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatBrl(val: number): string {
  return brlCurrencyFormatter.format(val)
}
</script>

<template>
  <div class="space-y-4">
    <!-- Cabeçalho -->
    <div class="flex items-center gap-3">
      <NuxtLink
        to="/"
        class="lg:hidden min-h-12 min-w-12 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-200 shrink-0"
        aria-label="Voltar para Abastecer"
      >
        <ArrowLeft class="w-5 h-5" />
      </NuxtLink>
      <div class="min-w-0">
        <h1 class="text-xl font-extrabold text-slate-50 truncate">
          Apoiar o Projeto
        </h1>
        <p class="text-xs text-slate-400 truncate">
          Mantenha a IA e a evolução do app vivas para todos
        </p>
      </div>
    </div>

    <!-- Status atual do usuário -->
    <section
      v-if="apoiadorOficial || effectivePlan === 'pro' || proExpired"
      class="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
      :class="
        apoiadorOficial || effectivePlan === 'pro'
          ? 'bg-amber-500/10 border-amber-400/45'
          : 'bg-slate-900 border-slate-800'
      "
    >
      <div class="flex items-center gap-2.5 min-w-0">
        <Award
          class="w-5 h-5 shrink-0"
          :class="apoiadorOficial || effectivePlan === 'pro' ? 'text-amber-300' : 'text-slate-400'"
        />
        <div class="min-w-0 text-xs">
          <p v-if="apoiadorOficial" class="font-extrabold text-amber-200">
            Você já possui o selo Apoiador Oficial
          </p>
          <p v-if="effectivePlan === 'pro'" class="text-slate-200">
            Plano Pro ativo
            <template v-if="proAteFormatted">
              até <strong>{{ proAteFormatted }}</strong>
              <span v-if="proDaysRemaining !== null"> ({{ proDaysRemaining }}d restantes)</span>
            </template>
            <template v-else> (vitalício)</template>
          </p>
          <p v-else-if="proExpired && proAteFormatted" class="text-slate-300">
            Seu período Pro encerrou em {{ proAteFormatted }}. Renove abaixo se desejar reativar os limites extras.
          </p>
        </div>
      </div>
    </section>

    <!-- Layout 2 colunas no Desktop (Propósito/Planos à esquerda + QR Pix sticky à direita) -->
    <div class="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
      <div class="space-y-4 lg:col-span-7">
        <!-- Propósito e Transparência -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
          <Heart class="w-5 h-5 text-amber-300" />
        </div>
        <div class="space-y-1.5">
          <h2 class="text-sm sm:text-base font-extrabold text-slate-50 leading-snug">
            Ajude a manter o Meus Veículos vivo, rápido e sem anúncios
          </h2>
          <p class="text-xs text-slate-300 leading-relaxed">
            O <strong>Meus Veículos</strong> é um projeto independente feito para quem cuida da moto e do carro na estrada — <strong>sem propagandas invasivas e sem vender seus dados</strong>.
          </p>
          <p class="text-xs text-slate-300 leading-relaxed">
            Cada leitura automática de bomba e painel, pergunta ao Assistente e roteiro inteligente consome créditos pagos de IA e infraestrutura em nuvem que hoje são custeados diretamente para que toda a comunidade possa usar.
          </p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-2.5 flex items-start gap-2">
          <Cpu class="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <div class="text-[11px] leading-snug">
            <strong class="block text-slate-100">Créditos de IA</strong>
            <span class="text-slate-400">OCR de fotos, Assistente e Planejador</span>
          </div>
        </div>
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-2.5 flex items-start gap-2">
          <Server class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div class="text-[11px] leading-snug">
            <strong class="block text-slate-100">Nuvem 24h</strong>
            <span class="text-slate-400">Banco, fotos privadas e Push</span>
          </div>
        </div>
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-2.5 flex items-start gap-2">
          <ShieldCheck class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div class="text-[11px] leading-snug">
            <strong class="block text-slate-100">Zero Anúncios</strong>
            <span class="text-slate-400">Uso gratuito sempre preservado</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Comparativo Grátis vs Pro -->
    <section class="grid grid-cols-2 gap-2.5">
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-1.5">
        <span class="inline-block px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-[10px] font-extrabold uppercase">
          Plano Grátis
        </span>
        <ul class="text-xs text-slate-300 space-y-1 pt-1">
          <li>• 5 leituras de foto / dia</li>
          <li>• 10 perguntas IA / dia</li>
          <li>• Manual e offline ilimitados</li>
        </ul>
      </div>

      <div class="rounded-2xl bg-slate-900 border border-amber-400/45 p-3.5 space-y-1.5">
        <span class="inline-block px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/50 text-amber-300 text-[10px] font-extrabold uppercase">
          Bônus Plano Pro
        </span>
        <ul class="text-xs text-slate-100 space-y-1 pt-1 font-medium">
          <li>• <strong>40 leituras</strong> de foto / dia</li>
          <li>• <strong>60 perguntas</strong> IA / dia</li>
          <li>• Selo <strong>Apoiador Oficial</strong>*</li>
        </ul>
      </div>
    </section>

    <!-- Seleção de Opção (Opção A equilibrada) -->
    <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-xs font-extrabold uppercase tracking-wider text-slate-300">
          Escolha como incentivar o projeto
        </h2>
        <span class="text-[11px] text-slate-400">Pix direto · sem taxas</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          v-for="tier in SUPPORT_TIERS"
          :key="tier.id"
          type="button"
          class="text-left rounded-2xl border p-3.5 transition space-y-1.5 relative"
          :class="
            selectedTierId === tier.id
              ? 'bg-amber-500/15 border-amber-400 shadow-lg'
              : tier.highlighted
                ? 'bg-slate-950 border-amber-500/35 hover:border-amber-400/70'
                : 'bg-slate-950 border-slate-800 hover:border-slate-600'
          "
          @click="selectedTierId = tier.id"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-base font-extrabold text-slate-50 tabular-nums">
              {{ formatBrl(tier.amount) }}
            </span>
            <span
              v-if="tier.highlighted"
              class="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase"
            >
              Mais escolhido
            </span>
          </div>
          <p class="text-xs font-extrabold text-amber-300">
            {{ tier.title }} · {{ tier.subtitle }}
          </p>
          <p class="text-[11px] text-slate-300 leading-snug">
            {{ tier.benefit }}
          </p>
        </button>
      </div>

      <!-- Valor livre -->
      <div
        class="rounded-2xl border p-3 space-y-2 transition cursor-pointer"
        :class="
          selectedTierId === 'custom'
            ? 'bg-cyan-500/10 border-cyan-400'
            : 'bg-slate-950 border-slate-800 hover:border-slate-600'
        "
        @click="selectedTierId = 'custom'"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-extrabold text-slate-100">Outro valor (Contribuição Livre)</span>
          <span class="text-[11px] text-slate-400">Qualquer valor a partir de R$ 2</span>
        </div>
        <div v-if="selectedTierId === 'custom'" class="flex items-center gap-2">
          <span class="text-sm font-bold text-slate-300">R$</span>
          <input
            :value="customAmountStr"
            type="text"
            inputmode="numeric"
            placeholder="0,00"
            class="flex-1 min-h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm font-bold text-slate-50 tabular-nums focus:outline-none focus:border-cyan-400"
            @input="handleCustomAmountInput"
            @click.stop
          />
        </div>
      </div>
    </section>
      </div>

      <!-- Coluna direita sticky no Desktop: QR Pix + Transparência -->
      <div class="space-y-4 lg:col-span-5 lg:sticky lg:top-20">
        <!-- Bloco Pix QR Code + Copia e Cola -->
        <section class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3.5">
      <div class="flex items-center gap-2">
        <Sparkles class="w-4 h-4 text-cyan-400" />
        <h2 class="text-sm font-extrabold text-slate-50">
          Pagamento rápido via Pix
        </h2>
      </div>

      <div
        v-if="!pixKey"
        class="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3.5 text-xs text-amber-200 flex items-start gap-2.5"
      >
        <AlertTriangle class="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
        <span>
          A chave Pix ainda não foi configurada nas variáveis de ambiente (`NUXT_PUBLIC_PIX_KEY`). Assim que for adicionada, o QR Code e o Copia e Cola aparecerão automaticamente aqui.
        </span>
      </div>

      <div
        v-else-if="effectiveAmount < 2"
        class="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3 text-xs text-amber-200"
      >
        Informe um valor de pelo menos R$ 2,00 para gerar o Pix.
      </div>

      <div v-else class="space-y-3.5">
        <div class="flex flex-col items-center gap-2.5 rounded-2xl bg-slate-950 border border-slate-800 p-4">
          <p class="text-xs font-bold text-slate-300">
            {{ activeLabel }} · <span class="text-amber-300 font-extrabold">{{ formatBrl(effectiveAmount) }}</span>
          </p>

          <img
            v-if="qrDataUrl"
            :src="qrDataUrl"
            alt="QR Code Pix para apoiar o Meus Veículos"
            class="w-48 h-48 rounded-xl bg-white p-2 shadow-lg"
          />
          <p v-else-if="qrError" class="text-xs text-amber-300 text-center">
            {{ qrError }}
          </p>

          <p class="text-[11px] text-slate-400 text-center">
            Favorecido: <strong class="text-slate-200">{{ pixName }}</strong>
          </p>
        </div>

        <button
          type="button"
          class="w-full min-h-12 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition"
          @click="handleCopyPix"
        >
          <Check v-if="copiedPix" class="w-4 h-4" />
          <Copy v-else class="w-4 h-4" />
          {{ copiedPix ? 'Pix Copia e Cola copiado!' : 'Copiar Pix Copia e Cola' }}
        </button>

        <div
          v-if="copiedPix"
          class="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 class="w-4 h-4 text-emerald-300 shrink-0" />
          <span>Agora abra o app do seu banco e escolha Pix -> Copia e Cola.</span>
        </div>

        <a
          v-if="whatsappUrl"
          :href="whatsappUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="w-full min-h-12 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-bold text-xs flex items-center justify-center gap-2 transition"
        >
          <MessageCircle class="w-4 h-4" />
          Já fiz o Pix — Enviar comprovante para ativar bônus
        </a>
      </div>
    </section>

    <!-- Nota de transparência jurídica -->
    <p class="text-[11px] text-slate-500 leading-relaxed px-1 pb-2">
      * O selo Apoiador Oficial é concedido a partir de R$ 19. Contribuição voluntária destinada exclusivamente ao custeio de créditos de IA, servidores e manutenção do aplicativo. Não configura sociedade, investimento ou cessão de direitos sobre o sistema.
    </p>
      </div>
    </div>
  </div>
</template>

