import type { Database } from '~/types/database.types'
import type { MaintenanceCategory } from '~/utils/maintenanceCalculations'
import {
  getComponentPositionLabel,
  getComponentTypeLabel,
  type VehicleComponentPosition,
  type VehicleComponentRecord,
  type VehicleComponentType,
  type VehicleDocumentRecord,
  type VehicleDocumentType,
} from '~/utils/vehicleLifecycle'

const LIFECYCLE_CACHE_PREFIX = 'meus_veiculos:cache:lifecycle:'

interface CachedLifecyclePayload {
  components: VehicleComponentRecord[]
  documents: VehicleDocumentRecord[]
}

export interface VehicleComponentInput {
  tipo_componente: VehicleComponentType
  posicao: VehicleComponentPosition
  marca: string
  modelo: string | null
  especificacao: string | null
  dot_codigo: string | null
  data_instalacao: string
  odo_instalacao: number
  vida_util_km: number | null
  vida_util_meses: number | null
  garantia_meses: number | null
  sulco_atual_mm: number | null
  severo_reduz_metade: boolean
  valor_pago: number
  observacoes: string | null
}

export interface VehicleDocumentInput {
  tipo: VehicleDocumentType
  titulo: string
  entidade: string | null
  numero_documento: string | null
  telefone_emergencia: string | null
  data_inicio: string | null
  data_vencimento: string | null
  valor: number | null
  observacoes: string | null
}

function readLifecycleCache(uid: string, vehicleId: string): CachedLifecyclePayload | null {
  if (!import.meta.client || !uid || !vehicleId) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${LIFECYCLE_CACHE_PREFIX}${uid}:${vehicleId}`)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as Partial<CachedLifecyclePayload>
    if (!Array.isArray(parsed.components) || !Array.isArray(parsed.documents)) {
      return null
    }
    return {
      components: parsed.components,
      documents: parsed.documents,
    }
  } catch {
    return null
  }
}

function writeLifecycleCache(
  uid: string,
  vehicleId: string,
  payload: CachedLifecyclePayload,
) {
  if (!import.meta.client || !uid || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`${LIFECYCLE_CACHE_PREFIX}${uid}:${vehicleId}`, JSON.stringify(payload))
  } catch {
    // Ignora falha de quota no localStorage
  }
}

function mapComponentToMaintenanceCategory(tipo: VehicleComponentType): MaintenanceCategory {
  switch (tipo) {
    case 'pneu':
      return 'pneus'
    case 'bateria':
      return 'eletrica'
    case 'transmissao':
      return 'transmissao'
    case 'pastilha_freio':
      return 'freios'
  }
}

export function useVehicleLifecycle() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { activeVehicle } = useActiveVehicle()
  const { createMaintenance } = useMaintenance()

  const components = useState<VehicleComponentRecord[]>('lifecycle:components', () => [])
  const documents = useState<VehicleDocumentRecord[]>('lifecycle:documents', () => [])
  const loadedVehicleId = useState<string | null>('lifecycle:loaded-vehicle-id', () => null)
  const loading = useState<boolean>('lifecycle:loading', () => false)
  const error = useState<string | null>('lifecycle:error', () => null)

  function hydrateLifecycleFromCache(
    vehicleId = activeVehicle.value?.id,
    uidOverride = userId.value,
  ): boolean {
    if (!uidOverride || !vehicleId) {
      return false
    }
    const cached = readLifecycleCache(uidOverride, vehicleId)
    if (!cached) {
      return false
    }
    components.value = cached.components
    documents.value = cached.documents
    loadedVehicleId.value = vehicleId
    return true
  }

  async function fetchLifecycle(
    vehicleId = activeVehicle.value?.id,
    force = false,
  ): Promise<CachedLifecyclePayload> {
    const uid = userId.value
    if (!uid || !vehicleId) {
      components.value = []
      documents.value = []
      loadedVehicleId.value = null
      return { components: [], documents: [] }
    }

    if (loadedVehicleId.value !== vehicleId) {
      hydrateLifecycleFromCache(vehicleId, uid)
    } else if (!force) {
      return { components: components.value, documents: documents.value }
    }

    if (import.meta.client && !navigator.onLine) {
      error.value = null
      return { components: components.value, documents: documents.value }
    }

    loading.value = true
    error.value = null
    try {
      const [compRes, docsRes] = await Promise.all([
        supabase
          .from('componentes_veiculo')
          .select('*')
          .eq('user_id', uid)
          .eq('veiculo_id', vehicleId)
          .order('status', { ascending: true })
          .order('data_instalacao', { ascending: false }),
        supabase
          .from('documentos_veiculo')
          .select('*')
          .eq('user_id', uid)
          .eq('veiculo_id', vehicleId)
          .order('data_vencimento', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false }),
      ])

      if (compRes.error) {
        throw compRes.error
      }
      if (docsRes.error) {
        throw docsRes.error
      }

      const nextComps = compRes.data ?? []
      const nextDocs = docsRes.data ?? []
      components.value = nextComps
      documents.value = nextDocs
      loadedVehicleId.value = vehicleId
      writeLifecycleCache(uid, vehicleId, { components: nextComps, documents: nextDocs })
      return { components: nextComps, documents: nextDocs }
    } catch (err) {
      error.value =
        err instanceof Error ? err.message : 'Erro ao carregar componentes e documentos.'
      return { components: components.value, documents: documents.value }
    } finally {
      loading.value = false
    }
  }

  async function createComponent(
    vehicleId: string,
    input: VehicleComponentInput,
  ): Promise<VehicleComponentRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: insertError } = await supabase
      .from('componentes_veiculo')
      .insert({
        user_id: uid,
        veiculo_id: vehicleId,
        tipo_componente: input.tipo_componente,
        posicao: input.posicao,
        status: 'ativo',
        marca: input.marca.trim(),
        modelo: input.modelo?.trim() || null,
        especificacao: input.especificacao?.trim() || null,
        dot_codigo: input.dot_codigo?.trim() || null,
        data_instalacao: input.data_instalacao,
        odo_instalacao: Math.round(input.odo_instalacao),
        vida_util_km: input.vida_util_km,
        vida_util_meses: input.vida_util_meses,
        garantia_meses: input.garantia_meses,
        sulco_atual_mm: input.sulco_atual_mm,
        severo_reduz_metade: input.severo_reduz_metade,
        valor_pago: input.valor_pago,
        observacoes: input.observacoes?.trim() || null,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível salvar componente.')
    }

    await fetchLifecycle(vehicleId, true)
    return data
  }

  async function updateComponent(
    comp: VehicleComponentRecord,
    input: Partial<VehicleComponentInput>,
  ): Promise<VehicleComponentRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: updateError } = await supabase
      .from('componentes_veiculo')
      .update({
        ...(input.tipo_componente !== undefined ? { tipo_componente: input.tipo_componente } : {}),
        ...(input.posicao !== undefined ? { posicao: input.posicao } : {}),
        ...(input.marca !== undefined ? { marca: input.marca.trim() } : {}),
        ...('modelo' in input ? { modelo: input.modelo?.trim() || null } : {}),
        ...('especificacao' in input ? { especificacao: input.especificacao?.trim() || null } : {}),
        ...('dot_codigo' in input ? { dot_codigo: input.dot_codigo?.trim() || null } : {}),
        ...(input.data_instalacao !== undefined ? { data_instalacao: input.data_instalacao } : {}),
        ...(input.odo_instalacao !== undefined
          ? { odo_instalacao: Math.round(input.odo_instalacao) }
          : {}),
        ...('vida_util_km' in input ? { vida_util_km: input.vida_util_km } : {}),
        ...('vida_util_meses' in input ? { vida_util_meses: input.vida_util_meses } : {}),
        ...('garantia_meses' in input ? { garantia_meses: input.garantia_meses } : {}),
        ...('sulco_atual_mm' in input ? { sulco_atual_mm: input.sulco_atual_mm } : {}),
        ...(input.severo_reduz_metade !== undefined
          ? { severo_reduz_metade: input.severo_reduz_metade }
          : {}),
        ...(input.valor_pago !== undefined ? { valor_pago: input.valor_pago } : {}),
        ...('observacoes' in input ? { observacoes: input.observacoes?.trim() || null } : {}),
      })
      .eq('id', comp.id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar componente.')
    }

    await fetchLifecycle(comp.veiculo_id, true)
    return data
  }

  async function replaceComponent(
    oldComp: VehicleComponentRecord,
    params: {
      dataRemocao: string
      odoRemocao: number
      motivoTroca?: string | null
      nextComponent?: VehicleComponentInput | null
      logInMaintenance?: boolean
      oficinaNome?: string | null
    },
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: retireError } = await supabase
      .from('componentes_veiculo')
      .update({
        status: 'substituido',
        data_remocao: params.dataRemocao,
        odo_remocao: Math.round(params.odoRemocao),
        motivo_troca: params.motivoTroca?.trim() || null,
      })
      .eq('id', oldComp.id)
      .eq('user_id', uid)

    if (retireError) {
      throw retireError
    }

    if (params.nextComponent) {
      await createComponent(oldComp.veiculo_id, params.nextComponent)
    } else {
      await fetchLifecycle(oldComp.veiculo_id, true)
    }

    if (params.logInMaintenance) {
      const targetComp = params.nextComponent
      const tipoLabel = getComponentTypeLabel(
        targetComp?.tipo_componente ?? (oldComp.tipo_componente as VehicleComponentType),
      )
      const posVal = targetComp?.posicao ?? (oldComp.posicao as VehicleComponentPosition)
      const posSuffix = posVal !== 'unico' ? ` (${getComponentPositionLabel(posVal)})` : ''
      const kmUsado = Math.max(0, Math.round(params.odoRemocao) - oldComp.odo_instalacao)

      const titulo = targetComp
        ? `Troca de ${tipoLabel}${posSuffix}: ${targetComp.marca}${targetComp.modelo ? ` ${targetComp.modelo}` : ''}`
        : `Remoção de ${tipoLabel}${posSuffix}: ${oldComp.marca}`

      const obsParts = [
        `Anterior (${oldComp.marca}${oldComp.modelo ? ` ${oldComp.modelo}` : ''}) durou ${kmUsado.toLocaleString('pt-BR')} km.`,
        targetComp?.especificacao ? `Novo: ${targetComp.especificacao}.` : null,
        params.motivoTroca?.trim() ? `Motivo: ${params.motivoTroca.trim()}.` : null,
      ].filter(Boolean)

      await createMaintenance(oldComp.veiculo_id, {
        plano_id: null,
        titulo,
        tipo: 'preventiva',
        categoria: mapComponentToMaintenanceCategory(
          targetComp?.tipo_componente ?? (oldComp.tipo_componente as VehicleComponentType),
        ),
        marco_km: null,
        data_realizacao: targetComp?.data_instalacao ?? params.dataRemocao,
        odo_km: Math.round(targetComp?.odo_instalacao ?? params.odoRemocao),
        valor_total: targetComp?.valor_pago ?? 0,
        oficina_nome: params.oficinaNome?.trim() || null,
        garantia_carimbada: false,
        observacoes: obsParts.join(' '),
      })
    }
  }

  async function deleteComponent(comp: VehicleComponentRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('componentes_veiculo')
      .delete()
      .eq('id', comp.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchLifecycle(comp.veiculo_id, true)
  }

  async function createDocument(
    vehicleId: string,
    input: VehicleDocumentInput,
  ): Promise<VehicleDocumentRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: insertError } = await supabase
      .from('documentos_veiculo')
      .insert({
        user_id: uid,
        veiculo_id: vehicleId,
        tipo: input.tipo,
        titulo: input.titulo.trim(),
        entidade: input.entidade?.trim() || null,
        numero_documento: input.numero_documento?.trim() || null,
        telefone_emergencia: input.telefone_emergencia?.trim() || null,
        data_inicio: input.data_inicio || null,
        data_vencimento: input.data_vencimento || null,
        valor: input.valor,
        observacoes: input.observacoes?.trim() || null,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível salvar documento.')
    }

    await fetchLifecycle(vehicleId, true)
    return data
  }

  async function updateDocument(
    doc: VehicleDocumentRecord,
    input: VehicleDocumentInput,
  ): Promise<VehicleDocumentRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: updateError } = await supabase
      .from('documentos_veiculo')
      .update({
        tipo: input.tipo,
        titulo: input.titulo.trim(),
        entidade: input.entidade?.trim() || null,
        numero_documento: input.numero_documento?.trim() || null,
        telefone_emergencia: input.telefone_emergencia?.trim() || null,
        data_inicio: input.data_inicio || null,
        data_vencimento: input.data_vencimento || null,
        valor: input.valor,
        observacoes: input.observacoes?.trim() || null,
      })
      .eq('id', doc.id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar documento.')
    }

    await fetchLifecycle(doc.veiculo_id, true)
    return data
  }

  async function deleteDocument(doc: VehicleDocumentRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('documentos_veiculo')
      .delete()
      .eq('id', doc.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchLifecycle(doc.veiculo_id, true)
  }

  return {
    components,
    documents,
    loadedVehicleId,
    loading,
    error,
    hydrateLifecycleFromCache,
    fetchLifecycle,
    createComponent,
    updateComponent,
    replaceComponent,
    deleteComponent,
    createDocument,
    updateDocument,
    deleteDocument,
  }
}

