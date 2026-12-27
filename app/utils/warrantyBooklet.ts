import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  diffDaysIso,
  type EvaluatedMaintenancePlan,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
  type MaintenanceVehicleContext,
} from '~/utils/maintenanceCalculations'

export type CfmotoRevisionPackage = 'entrega' | 'A' | 'B' | 'C'

export type WarrantySlotStatus = 'concluida' | 'proxima' | 'futura'

export interface WarrantyBookletSlot {
  key: string
  order: number
  label: string
  marcoKm: number
  prazoMeses: number | null
  toleranciaKm: number
  janelaKmMin: number
  janelaKmMax: number
  pkg: CfmotoRevisionPackage | null
  itemsPrevistos: string[]
  status: WarrantySlotStatus
  execution: MaintenanceRecord | null
  isWithinWarranty36m: boolean
}

export interface WarrantyCoverageSummary {
  baseDateIso: string | null
  vehicleEndIso: string | null
  vehicleDaysRemaining: number | null
  vehicleExpired: boolean
  batteryEndIso: string | null
  batteryDaysRemaining: number | null
  batteryExpired: boolean
  activationStartIso: string | null
  activationEndIso: string | null
  activationWindowStatus: 'aguardando' | 'aberta' | 'encerrada' | 'sem_data'
}

export const CFMOTO_WARRANTY_GUIDE = {
  titulo: 'Termo de Garantia CFMOTO Brasil (Resumo Oficial)',
  prazos: [
    {
      label: 'Garantia do veículo (Regular ou Profissional)',
      valor: '36 meses (3 anos)',
      detalhe: 'Contados da emissão da Nota Fiscal, já incluindo os 90 dias legais (CDC).',
    },
    {
      label: 'Ativação obrigatória pelo cliente (2 etapas)',
      valor: '1 a 5 semanas após a NF',
      detalhe: 'Sem validar no site da CFMOTO nesse prazo, perde os 33 meses contratuais e fica só com os 3 meses legais.',
    },
    {
      label: 'Bateria ROUTE',
      valor: '180 dias da venda',
      detalhe: 'Limitado a 365 dias da data de fabricação gravada na face traseira da bateria.',
    },
    {
      label: 'Peças e acessórios originais',
      valor: '90 dias',
      detalhe: 'Garantia legal, desde que adquiridos e instalados em concessionária autorizada CFMOTO.',
    },
    {
      label: 'Tolerância oficial das revisões',
      valor: '±10% (km e tempo)',
      detalhe: 'Ex.: 1.000 km (±100 km) ou 5.000 km (±500 km). As revisões podem ser feitas em qualquer concessionária CFMOTO do Brasil.',
    },
  ],
  pacotes: [
    {
      codigo: 'A' as const,
      titulo: 'Revisão A',
      periodos: '1.000 km / 3m · 5.000 km / 6m · 15.000 km / 18m · 25.000 km / 30m · 35.000 km / 42m',
      itens: [
        'Óleo do Motor (SAE 10W-40 JASO MA2 — 2,4 L)',
        'Arruela do Bujão de Drenagem de Óleo',
        'Filtro de Óleo do Motor',
      ],
    },
    {
      codigo: 'B' as const,
      titulo: 'Revisão B',
      periodos: '10.000 km / 12m · 30.000 km / 36m (inclui itens da Revisão A)',
      itens: ['Vela de Ignição (NGK CR8EI)'],
    },
    {
      codigo: 'C' as const,
      titulo: 'Revisão C',
      periodos: '20.000 km / 24m · 40.000 km / 48m (inclui itens A + B aplicáveis)',
      itens: [
        'Kit de manutenção para amortecedores dianteiros',
        'Filtro de Ar do Motor',
        'Filtro de Combustível (*não contemplado em alguns modelos)',
        'Líquido de Arrefecimento (OAT orgânico)',
        'Fluido de Freio (DOT 4)',
      ],
    },
    {
      codigo: '40k' as const,
      titulo: 'Item Extra (40.000 km)',
      periodos: 'A cada 40.000 km ou 48 meses',
      itens: ['Junta de Borracha da Tampa de Válvulas'],
    },
  ],
  usoSevero: [
    'Imersão frequente em lama, água ou areia;',
    'Corrida ou utilização em alta rotação do motor;',
    'Operação prolongada com carga pesada ou baixa velocidade;',
    'Veículo ligado em marcha lenta por grandes períodos;',
    'Transitar por longos períodos em trânsito congestionado a baixas velocidades;',
    'Operação em climas frios por curtos períodos;',
    'Veículos usados para operações comerciais ou para trabalho (exige reduzir os intervalos pela metade).',
  ],
  perdaGarantia: [
    'Realizar revisões periódicas fora da rede de concessionárias autorizadas CFMOTO;',
    'Substituir peças genuínas por não originais ou não certificadas pela CFMOTO Brasil;',
    'Qualquer modificação do veículo, alteração do chassi ou etiqueta de identificação;',
    'Instalar acessórios não originais ou serviços realizados fora da rede autorizada;',
    'Descumprimento do Plano de Manutenção além da tolerância de ±10% (km, horas ou tempo).',
  ],
  naoCobertos: [
    'Óleos lubrificantes, graxas, combustível, aditivos, fluidos, lavagens, ajustes e regulagens;',
    'Desgaste natural: pneus, amortecedores, correntes, correias, rolamentos, filtros, vela, pastilhas e discos de freio, juntas, lâmpadas, fusíveis, relés, buchas, CVT e borrachas;',
    'Despesas indiretas: transporte, reboque/guincho, hospedagem e deslocamento até a concessionária.',
  ],
  observacaoTempo:
    'No app, os alertas de revisão subsequentes continuam sendo calculados em +6 meses (±18 dias) a partir da data da última revisão realizada. O Termo impresso (pág. 12) menciona a data de emissão da NF como referência — confirme sempre com sua concessionária.',
} as const

const PACKAGE_A_ITEMS = [
  'Óleo do Motor (SAE 10W-40 JASO MA2 — 2,4 L)',
  'Arruela do Bujão de Drenagem de Óleo',
  'Filtro de Óleo do Motor',
]

const PACKAGE_B_ITEMS = ['Vela de Ignição (CR8EI)']

const PACKAGE_C_ITEMS = [
  'Kit de manutenção dos amortecedores dianteiros',
  'Filtro de Ar do Motor',
  'Filtro de Combustível (*se aplicável ao modelo)',
  'Líquido de Arrefecimento (OAT orgânico)',
  'Fluido de Freio (DOT 4)',
]

const EXTRA_40K_ITEMS = ['Junta de Borracha da Tampa de Válvulas']

interface CfmotoSlotDef {
  order: number
  label: string
  marcoKm: number
  prazoMeses: number | null
  toleranciaKm: number
}

const CFMOTO_BOOKLET_DEFS: readonly CfmotoSlotDef[] = [
  { order: 0, label: '0 km (Entrega)', marcoKm: 0, prazoMeses: 0, toleranciaKm: 0 },
  { order: 1, label: '1ª Revisão', marcoKm: 1000, prazoMeses: 3, toleranciaKm: 100 },
  { order: 2, label: '2ª Revisão', marcoKm: 5000, prazoMeses: 6, toleranciaKm: 500 },
  { order: 3, label: '3ª Revisão', marcoKm: 10000, prazoMeses: 12, toleranciaKm: 500 },
  { order: 4, label: '4ª Revisão', marcoKm: 15000, prazoMeses: 18, toleranciaKm: 500 },
  { order: 5, label: '5ª Revisão', marcoKm: 20000, prazoMeses: 24, toleranciaKm: 500 },
  { order: 6, label: '6ª Revisão', marcoKm: 25000, prazoMeses: 30, toleranciaKm: 500 },
  { order: 7, label: '7ª Revisão', marcoKm: 30000, prazoMeses: 36, toleranciaKm: 500 },
  { order: 8, label: '8ª Revisão', marcoKm: 35000, prazoMeses: 42, toleranciaKm: 500 },
  { order: 9, label: '9ª Revisão', marcoKm: 40000, prazoMeses: 48, toleranciaKm: 500 },
  { order: 10, label: '10ª Revisão', marcoKm: 45000, prazoMeses: 54, toleranciaKm: 500 },
  { order: 11, label: '11ª Revisão', marcoKm: 50000, prazoMeses: 60, toleranciaKm: 500 },
  { order: 12, label: '12ª Revisão', marcoKm: 55000, prazoMeses: 66, toleranciaKm: 500 },
  { order: 13, label: '13ª Revisão', marcoKm: 60000, prazoMeses: 72, toleranciaKm: 500 },
  { order: 14, label: '14ª Revisão', marcoKm: 65000, prazoMeses: 78, toleranciaKm: 500 },
  { order: 15, label: '15ª Revisão', marcoKm: 70000, prazoMeses: 84, toleranciaKm: 500 },
  { order: 16, label: '16ª Revisão', marcoKm: 75000, prazoMeses: 90, toleranciaKm: 500 },
  { order: 17, label: '17ª Revisão', marcoKm: 80000, prazoMeses: 96, toleranciaKm: 500 },
]

export function isCfmotoVehicle(
  vehicle: Pick<MaintenanceVehicleContext, 'marca' | 'modelo' | 'apelido'>,
): boolean {
  const combined = `${vehicle.marca} ${vehicle.modelo} ${vehicle.apelido}`.toLowerCase()
  return combined.includes('cfmoto') || combined.includes('ibex') || combined.includes('700mt')
}

function resolveCfmotoPackageAndItems(marcoKm: number): {
  pkg: CfmotoRevisionPackage
  items: string[]
} {
  if (marcoKm === 0) {
    return {
      pkg: 'entrega',
      items: ['Entrega técnica e checklist de fábrica na concessionária'],
    }
  }
  if (marcoKm % 20000 === 0) {
    const items = [...PACKAGE_A_ITEMS, ...PACKAGE_C_ITEMS]
    if (marcoKm % 40000 === 0) {
      items.push(...EXTRA_40K_ITEMS)
    }
    return { pkg: 'C', items }
  }
  if (marcoKm === 10000 || marcoKm === 30000 || marcoKm === 50000 || marcoKm === 70000) {
    return {
      pkg: 'B',
      items: [...PACKAGE_A_ITEMS, ...PACKAGE_B_ITEMS],
    }
  }
  return { pkg: 'A', items: [...PACKAGE_A_ITEMS] }
}

function formatTodayUtcIso(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function evaluateWarrantyCoverage(
  vehicle: Pick<MaintenanceVehicleContext, 'data_emissao_nf' | 'data_entrega'>,
  todayIso?: string,
): WarrantyCoverageSummary {
  const today = (todayIso ?? formatTodayUtcIso()).slice(0, 10)
  const baseDateIso = (vehicle.data_emissao_nf || vehicle.data_entrega || '').slice(0, 10) || null

  if (!baseDateIso) {
    return {
      baseDateIso: null,
      vehicleEndIso: null,
      vehicleDaysRemaining: null,
      vehicleExpired: false,
      batteryEndIso: null,
      batteryDaysRemaining: null,
      batteryExpired: false,
      activationStartIso: null,
      activationEndIso: null,
      activationWindowStatus: 'sem_data',
    }
  }

  const vehicleEndIso = addMonthsToIsoDate(baseDateIso, 36)
  const vehicleDaysRemaining = vehicleEndIso ? diffDaysIso(today, vehicleEndIso) : null
  const batteryEndIso = addDaysToIsoDate(baseDateIso, 180)
  const batteryDaysRemaining = batteryEndIso ? diffDaysIso(today, batteryEndIso) : null

  const activationStartIso = addDaysToIsoDate(baseDateIso, 7)
  const activationEndIso = addDaysToIsoDate(baseDateIso, 35)
  let activationWindowStatus: WarrantyCoverageSummary['activationWindowStatus'] = 'sem_data'
  if (activationStartIso && activationEndIso) {
    if (today < activationStartIso) {
      activationWindowStatus = 'aguardando'
    } else if (today <= activationEndIso) {
      activationWindowStatus = 'aberta'
    } else {
      activationWindowStatus = 'encerrada'
    }
  }

  return {
    baseDateIso,
    vehicleEndIso,
    vehicleDaysRemaining,
    vehicleExpired: vehicleDaysRemaining !== null && vehicleDaysRemaining < 0,
    batteryEndIso,
    batteryDaysRemaining,
    batteryExpired: batteryDaysRemaining !== null && batteryDaysRemaining < 0,
    activationStartIso,
    activationEndIso,
    activationWindowStatus,
  }
}

export function buildWarrantyBookletSlots(
  vehicle: Pick<MaintenanceVehicleContext, 'marca' | 'modelo' | 'apelido'>,
  fixedPlan: MaintenancePlanRecord | null,
  maintenances: readonly MaintenanceRecord[],
  evaluatedFixedPlan?: EvaluatedMaintenancePlan | null,
): WarrantyBookletSlot[] {
  const cfmoto = isCfmotoVehicle(vehicle)

  let defs: Array<{
    order: number
    label: string
    marcoKm: number
    prazoMeses: number | null
    toleranciaKm: number
    pkg: CfmotoRevisionPackage | null
    items: string[]
  }> = []

  if (cfmoto) {
    defs = CFMOTO_BOOKLET_DEFS.map((d) => {
      const { pkg, items } = resolveCfmotoPackageAndItems(d.marcoKm)
      return {
        ...d,
        pkg,
        items,
      }
    })
  } else if (fixedPlan && (fixedPlan.primeiro_marco_km || fixedPlan.intervalo_km)) {
    const first = fixedPlan.primeiro_marco_km ?? fixedPlan.intervalo_km ?? 5000
    const step = fixedPlan.intervalo_km ?? 5000
    const firstMonths = fixedPlan.primeiro_prazo_meses ?? fixedPlan.intervalo_meses ?? 6
    const stepMonths = fixedPlan.intervalo_meses ?? 6
    defs.push({
      order: 0,
      label: '0 km (Entrega)',
      marcoKm: 0,
      prazoMeses: 0,
      toleranciaKm: 0,
      pkg: 'entrega',
      items: ['Entrega técnica'],
    })
    for (let i = 1; i <= 8; i++) {
      const marcoKm = i === 1 ? first : first + (i - 1) * step
      const prazoMeses = i === 1 ? firstMonths : firstMonths + (i - 1) * stepMonths
      const tol = i === 1 ? (fixedPlan.tolerancia_primeiro_km ?? 100) : (fixedPlan.tolerancia_km ?? 500)
      defs.push({
        order: i,
        label: `${i}ª Revisão`,
        marcoKm,
        prazoMeses,
        toleranciaKm: tol,
        pkg: null,
        items: [],
      })
    }
  } else {
    return []
  }

  const candidateExecs = maintenances.filter(
    (m) => m.tipo === 'revisao_garantia' || (fixedPlan && m.plano_id === fixedPlan.id),
  )

  const usedExecIds = new Set<string>()
  const nextTargetMarcoKm = evaluatedFixedPlan?.nextMarcoKm ?? null

  const matched = defs.map((def) => {
    let exec: MaintenanceRecord | null = null

    if (def.marcoKm === 0) {
      exec =
        candidateExecs.find(
          (m) =>
            !usedExecIds.has(m.id) &&
            (m.marco_km === 0 || m.titulo.toLowerCase().includes('entrega')),
        ) ?? null
    } else {
      exec =
        candidateExecs.find(
          (m) => !usedExecIds.has(m.id) && m.marco_km !== null && m.marco_km === def.marcoKm,
        ) ?? null

      if (!exec) {
        const tol = Math.max(def.toleranciaKm, 150)
        exec =
          candidateExecs.find(
            (m) =>
              !usedExecIds.has(m.id) &&
              m.marco_km === null &&
              Math.abs(m.odo_km - def.marcoKm) <= tol,
          ) ?? null
      }
    }

    if (exec) {
      usedExecIds.add(exec.id)
    }

    return {
      def,
      exec,
    }
  })

  // Descobre qual é o próximo marco em aberto (ignora slot 0 km Entrega para priorizar 1ª/2ª revisão)
  let nextOpenOrder: number | null = null
  if (nextTargetMarcoKm !== null) {
    const exactOpen = matched.find((m) => m.def.marcoKm === nextTargetMarcoKm && !m.exec)
    if (exactOpen) {
      nextOpenOrder = exactOpen.def.order
    }
  }
  if (nextOpenOrder === null) {
    const firstOpen = matched.find((m) => m.def.order >= 1 && !m.exec)
    nextOpenOrder = firstOpen?.def.order ?? null
  }

  return matched.map(({ def, exec }) => {
    const status: WarrantySlotStatus = exec
      ? 'concluida'
      : nextOpenOrder === def.order
        ? 'proxima'
        : 'futura'

    return {
      key: `marco-${def.marcoKm}`,
      order: def.order,
      label: def.label,
      marcoKm: def.marcoKm,
      prazoMeses: def.prazoMeses,
      toleranciaKm: def.toleranciaKm,
      janelaKmMin: Math.max(0, def.marcoKm - def.toleranciaKm),
      janelaKmMax: def.marcoKm + def.toleranciaKm,
      pkg: def.pkg,
      itemsPrevistos: def.items,
      status,
      execution: exec,
      isWithinWarranty36m: def.prazoMeses !== null ? def.prazoMeses <= 36 : false,
    }
  })
}

export function getPackageBadgeMeta(pkg: CfmotoRevisionPackage | null): {
  label: string
  className: string
} | null {
  switch (pkg) {
    case 'entrega':
      return {
        label: 'Entrega',
        className: 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200',
      }
    case 'A':
      return {
        label: 'Pacote A',
        className: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300',
      }
    case 'B':
      return {
        label: 'Pacote B',
        className: 'bg-sky-500/15 border-sky-400/50 text-sky-300',
      }
    case 'C':
      return {
        label: 'Pacote C',
        className: 'bg-amber-500/15 border-amber-400/50 text-amber-300',
      }
    default:
      return null
  }
}

