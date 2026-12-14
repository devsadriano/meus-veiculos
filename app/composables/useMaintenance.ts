import type { Database, Tables, TablesUpdate } from '~/types/database.types'
import {
  getDefaultMaintenancePresets,
  type MaintenanceCategory,
  type MaintenanceEntryType,
  type MaintenancePlanRecord,
  type MaintenanceRecord,
  type MaintenanceRuleType,
} from '~/utils/maintenanceCalculations'

const STORAGE_BUCKET = 'manutencoes-comprovantes'
const MAINT_CACHE_PREFIX = 'meus_veiculos:cache:maintenance:'
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024

interface CachedMaintenancePayload {
  plans: MaintenancePlanRecord[]
  maintenances: MaintenanceRecord[]
}

export interface MaintenancePlanInput {
  nome: string
  categoria: MaintenanceCategory
  tipo_regra: MaintenanceRuleType
  primeiro_marco_km: number | null
  intervalo_km: number | null
  tolerancia_primeiro_km: number
  tolerancia_km: number
  primeiro_prazo_meses: number | null
  tolerancia_primeiro_dias: number
  intervalo_meses: number | null
  tolerancia_dias: number
  severo_reduz_metade: boolean
  especificacao: string | null
  ativo?: boolean
}

export interface MaintenanceEntryInput {
  plano_id: string | null
  titulo: string
  tipo: MaintenanceEntryType
  categoria: MaintenanceCategory
  marco_km: number | null
  data_realizacao: string
  odo_km: number
  valor_total: number
  oficina_nome: string | null
  garantia_carimbada: boolean
  observacoes: string | null
}

function readMaintenanceCache(uid: string, vehicleId: string): CachedMaintenancePayload | null {
  if (!import.meta.client || !uid || !vehicleId) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${MAINT_CACHE_PREFIX}${uid}:${vehicleId}`)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<CachedMaintenancePayload>
    if (!Array.isArray(parsed.plans) || !Array.isArray(parsed.maintenances)) {
      return null
    }
    return {
      plans: parsed.plans,
      maintenances: parsed.maintenances,
    }
  } catch {
    return null
  }
}

function writeMaintenanceCache(
  uid: string,
  vehicleId: string,
  payload: CachedMaintenancePayload,
) {
  if (!import.meta.client || !uid || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`${MAINT_CACHE_PREFIX}${uid}:${vehicleId}`, JSON.stringify(payload))
  } catch {
    // Ignora falha de quota no localStorage
  }
}

export function useMaintenance() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { activeVehicle } = useActiveVehicle()
  const { triggerVehicleAlertCheck } = usePushNotifications()

  const plans = useState<MaintenancePlanRecord[]>('maintenance:plans', () => [])
  const maintenances = useState<MaintenanceRecord[]>('maintenance:entries', () => [])
  const signedReceiptUrls = useState<Record<string, string>>('maintenance:signed-urls', () => ({}))
  const loadedVehicleId = useState<string | null>('maintenance:loaded-vehicle-id', () => null)
  const loading = useState<boolean>('maintenance:loading', () => false)
  const error = useState<string | null>('maintenance:error', () => null)

  function hydrateMaintenanceFromCache(
    vehicleId = activeVehicle.value?.id,
    uidOverride = userId.value,
  ): boolean {
    if (!uidOverride || !vehicleId) {
      return false
    }
    const cached = readMaintenanceCache(uidOverride, vehicleId)
    if (!cached) {
      return false
    }
    plans.value = cached.plans
    maintenances.value = cached.maintenances
    loadedVehicleId.value = vehicleId
    return true
  }

  async function hydrateSignedReceipts(items: MaintenanceRecord[]) {
    const paths = items
      .map((item) => item.comprovante_url)
      .filter((p): p is string => Boolean(p) && !signedReceiptUrls.value[p!])

    if (paths.length === 0) {
      return
    }
    try {
      const { data } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrls(paths, 1800)
      if (!data) {
        return
      }
      const next = { ...signedReceiptUrls.value }
      for (const item of data) {
        if (item.path && item.signedUrl) {
          next[item.path] = item.signedUrl
        }
      }
      signedReceiptUrls.value = next
    } catch {
      // Não bloqueia carregamento da tela se falhar URL assinada
    }
  }

  async function fetchMaintenance(
    vehicleId = activeVehicle.value?.id,
    force = false,
  ): Promise<CachedMaintenancePayload> {
    const uid = userId.value
    if (!uid || !vehicleId) {
      plans.value = []
      maintenances.value = []
      loadedVehicleId.value = null
      return { plans: [], maintenances: [] }
    }

    if (loadedVehicleId.value !== vehicleId) {
      hydrateMaintenanceFromCache(vehicleId, uid)
    } else if (!force) {
      return { plans: plans.value, maintenances: maintenances.value }
    }

    if (import.meta.client && !navigator.onLine) {
      error.value = null
      return { plans: plans.value, maintenances: maintenances.value }
    }

    loading.value = true
    error.value = null
    try {
      const [plansRes, entriesRes] = await Promise.all([
        supabase
          .from('planos_manutencao')
          .select('*')
          .eq('user_id', uid)
          .eq('veiculo_id', vehicleId)
          .order('ordem', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('manutencoes')
          .select('*')
          .eq('user_id', uid)
          .eq('veiculo_id', vehicleId)
          .order('data_realizacao', { ascending: false })
          .order('odo_km', { ascending: false }),
      ])

      if (plansRes.error) {
        throw plansRes.error
      }
      if (entriesRes.error) {
        throw entriesRes.error
      }

      const nextPlans = plansRes.data ?? []
      const nextMaint = entriesRes.data ?? []

      plans.value = nextPlans
      maintenances.value = nextMaint
      loadedVehicleId.value = vehicleId
      writeMaintenanceCache(uid, vehicleId, { plans: nextPlans, maintenances: nextMaint })

      if (nextMaint.some((m) => Boolean(m.comprovante_url))) {
        void hydrateSignedReceipts(nextMaint)
      }

      return { plans: nextPlans, maintenances: nextMaint }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao carregar manutenções.'
      return { plans: plans.value, maintenances: maintenances.value }
    } finally {
      loading.value = false
    }
  }

  async function applyDefaultMaintenancePlan(vehicle: Tables<'veiculos'>): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const presets = getDefaultMaintenancePresets(vehicle)
    const { error: insertError } = await supabase.from('planos_manutencao').insert(
      presets.map((preset) => ({
        user_id: uid,
        veiculo_id: vehicle.id,
        nome: preset.nome,
        categoria: preset.categoria,
        tipo_regra: preset.tipo_regra,
        primeiro_marco_km: preset.primeiro_marco_km,
        intervalo_km: preset.intervalo_km,
        tolerancia_primeiro_km: preset.tolerancia_primeiro_km,
        tolerancia_km: preset.tolerancia_km,
        primeiro_prazo_meses: preset.primeiro_prazo_meses,
        tolerancia_primeiro_dias: preset.tolerancia_primeiro_dias,
        intervalo_meses: preset.intervalo_meses,
        tolerancia_dias: preset.tolerancia_dias,
        severo_reduz_metade: preset.severo_reduz_metade,
        especificacao: preset.especificacao,
        ativo: true,
        ordem: preset.ordem,
      })),
    )

    if (insertError) {
      throw insertError
    }

    await fetchMaintenance(vehicle.id, true)
  }

  async function createPlan(
    vehicleId: string,
    input: MaintenancePlanInput,
  ): Promise<MaintenancePlanRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const nextOrder = plans.value.reduce((max, p) => Math.max(max, p.ordem), 0) + 1
    const { data, error: insertError } = await supabase
      .from('planos_manutencao')
      .insert({
        user_id: uid,
        veiculo_id: vehicleId,
        nome: input.nome.trim(),
        categoria: input.categoria,
        tipo_regra: input.tipo_regra,
        primeiro_marco_km: input.primeiro_marco_km,
        intervalo_km: input.intervalo_km,
        tolerancia_primeiro_km: input.tolerancia_primeiro_km,
        tolerancia_km: input.tolerancia_km,
        primeiro_prazo_meses: input.primeiro_prazo_meses,
        tolerancia_primeiro_dias: input.tolerancia_primeiro_dias,
        intervalo_meses: input.intervalo_meses,
        tolerancia_dias: input.tolerancia_dias,
        severo_reduz_metade: input.severo_reduz_metade,
        especificacao: input.especificacao?.trim() || null,
        ativo: input.ativo ?? true,
        ordem: nextOrder,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível criar regra de manutenção.')
    }

    await fetchMaintenance(vehicleId, true)
    void triggerVehicleAlertCheck(vehicleId)
    return data
  }

  async function updatePlan(
    planId: string,
    vehicleId: string,
    input: Partial<MaintenancePlanInput>,
  ): Promise<MaintenancePlanRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const payload: TablesUpdate<'planos_manutencao'> = { ...input }
    if (typeof input.nome === 'string') {
      payload.nome = input.nome.trim()
    }
    if ('especificacao' in input) {
      payload.especificacao = input.especificacao?.trim() || null
    }

    const { data, error: updateError } = await supabase
      .from('planos_manutencao')
      .update(payload)
      .eq('id', planId)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar regra de manutenção.')
    }

    await fetchMaintenance(vehicleId, true)
    void triggerVehicleAlertCheck(vehicleId)
    return data
  }

  async function deletePlan(plan: MaintenancePlanRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('planos_manutencao')
      .delete()
      .eq('id', plan.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchMaintenance(plan.veiculo_id, true)
  }

  async function uploadReceiptFile(
    uid: string,
    vehicleId: string,
    file: File,
  ): Promise<string> {
    if (file.size > MAX_RECEIPT_BYTES) {
      throw new Error('O comprovante excede o limite de 5 MB.')
    }

    const lower = file.name.toLowerCase()
    let ext = 'jpg'
    let contentType = file.type || 'image/jpeg'
    if (lower.endsWith('.pdf') || contentType === 'application/pdf') {
      ext = 'pdf'
      contentType = 'application/pdf'
    } else if (lower.endsWith('.png') || contentType === 'image/png') {
      ext = 'png'
      contentType = 'image/png'
    } else if (lower.endsWith('.webp') || contentType === 'image/webp') {
      ext = 'webp'
      contentType = 'image/webp'
    }

    const path = `${uid}/${vehicleId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { contentType, upsert: false })

    if (uploadError) {
      throw uploadError
    }

    return path
  }

  async function createMaintenance(
    vehicleId: string,
    input: MaintenanceEntryInput,
    receiptFile?: File | null,
  ): Promise<MaintenanceRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    let comprovantePath: string | null = null
    if (receiptFile) {
      comprovantePath = await uploadReceiptFile(uid, vehicleId, receiptFile)
    }

    const { data, error: insertError } = await supabase
      .from('manutencoes')
      .insert({
        user_id: uid,
        veiculo_id: vehicleId,
        plano_id: input.plano_id,
        titulo: input.titulo.trim(),
        tipo: input.tipo,
        categoria: input.categoria,
        marco_km: input.marco_km,
        data_realizacao: input.data_realizacao,
        odo_km: Math.round(input.odo_km),
        valor_total: input.valor_total,
        oficina_nome: input.oficina_nome?.trim() || null,
        garantia_carimbada: input.garantia_carimbada,
        observacoes: input.observacoes?.trim() || null,
        comprovante_url: comprovantePath,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível salvar manutenção.')
    }

    await fetchMaintenance(vehicleId, true)
    void triggerVehicleAlertCheck(vehicleId)
    return data
  }

  async function updateMaintenance(
    entry: MaintenanceRecord,
    input: MaintenanceEntryInput,
    receiptFile?: File | null,
    removeExistingReceipt = false,
  ): Promise<MaintenanceRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    let nextReceiptPath = removeExistingReceipt ? null : entry.comprovante_url
    if (receiptFile) {
      nextReceiptPath = await uploadReceiptFile(uid, entry.veiculo_id, receiptFile)
    }

    if ((removeExistingReceipt || receiptFile) && entry.comprovante_url) {
      await supabase.storage.from(STORAGE_BUCKET).remove([entry.comprovante_url]).catch(() => {})
    }

    const { data, error: updateError } = await supabase
      .from('manutencoes')
      .update({
        plano_id: input.plano_id,
        titulo: input.titulo.trim(),
        tipo: input.tipo,
        categoria: input.categoria,
        marco_km: input.marco_km,
        data_realizacao: input.data_realizacao,
        odo_km: Math.round(input.odo_km),
        valor_total: input.valor_total,
        oficina_nome: input.oficina_nome?.trim() || null,
        garantia_carimbada: input.garantia_carimbada,
        observacoes: input.observacoes?.trim() || null,
        comprovante_url: nextReceiptPath,
      })
      .eq('id', entry.id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar manutenção.')
    }

    await fetchMaintenance(entry.veiculo_id, true)
    return data
  }

  async function deleteMaintenance(entry: MaintenanceRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    if (entry.comprovante_url) {
      await supabase.storage.from(STORAGE_BUCKET).remove([entry.comprovante_url]).catch(() => {})
    }

    const { error: deleteError } = await supabase
      .from('manutencoes')
      .delete()
      .eq('id', entry.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchMaintenance(entry.veiculo_id, true)
  }

  async function getReceiptUrl(path: string): Promise<string | null> {
    if (signedReceiptUrls.value[path]) {
      return signedReceiptUrls.value[path]!
    }
    try {
      const { data } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, 1800)
      if (data?.signedUrl) {
        signedReceiptUrls.value = {
          ...signedReceiptUrls.value,
          [path]: data.signedUrl,
        }
        return data.signedUrl
      }
      return null
    } catch {
      return null
    }
  }

  return {
    plans,
    maintenances,
    signedReceiptUrls,
    loadedVehicleId,
    loading,
    error,
    hydrateMaintenanceFromCache,
    fetchMaintenance,
    applyDefaultMaintenancePlan,
    createPlan,
    updatePlan,
    deletePlan,
    createMaintenance,
    updateMaintenance,
    deleteMaintenance,
    getReceiptUrl,
  }
}

