import type { Database } from '~/types/database.types'
import {
  getDefaultRoutinePresets,
  type RoutineVehicleContext,
  type VehicleRoutineRecord,
} from '~/utils/routineAlerts'

const ROUTINES_CACHE_PREFIX = 'meus_veiculos:cache:routines:'

export interface VehicleRoutineInput {
  codigo?: string
  titulo: string
  descricao: string | null
  intervalo_dias: number
  intervalo_recomendado_dias: number | null
  dica_recomendacao: string | null
  ultima_verificacao_em: string
  notificar_push: boolean
  ativo: boolean
}

function getTodayIsoLocal(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function readRoutinesCache(uid: string, vehicleId: string): VehicleRoutineRecord[] | null {
  if (!import.meta.client || !uid || !vehicleId) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${ROUTINES_CACHE_PREFIX}${uid}:${vehicleId}`)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as VehicleRoutineRecord[]) : null
  } catch {
    return null
  }
}

function writeRoutinesCache(uid: string, vehicleId: string, rows: VehicleRoutineRecord[]) {
  if (!import.meta.client || !uid || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`${ROUTINES_CACHE_PREFIX}${uid}:${vehicleId}`, JSON.stringify(rows))
  } catch {
    // Ignora falha de quota no localStorage
  }
}

export function useVehicleRoutines() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { activeVehicle } = useActiveVehicle()

  const routines = useState<VehicleRoutineRecord[]>('routines:list', () => [])
  const loadedVehicleId = useState<string | null>('routines:loaded-vehicle-id', () => null)
  const loading = useState<boolean>('routines:loading', () => false)
  const error = useState<string | null>('routines:error', () => null)

  function hydrateRoutinesFromCache(
    vehicleId = activeVehicle.value?.id,
    uidOverride = userId.value,
  ): boolean {
    if (!uidOverride || !vehicleId) {
      return false
    }
    const cached = readRoutinesCache(uidOverride, vehicleId)
    if (!cached) {
      return false
    }
    routines.value = cached
    loadedVehicleId.value = vehicleId
    return true
  }

  async function fetchRoutines(
    vehicleId = activeVehicle.value?.id,
    force = false,
  ): Promise<VehicleRoutineRecord[]> {
    const uid = userId.value
    if (!uid || !vehicleId) {
      routines.value = []
      loadedVehicleId.value = null
      return []
    }

    if (loadedVehicleId.value !== vehicleId) {
      hydrateRoutinesFromCache(vehicleId, uid)
    } else if (!force) {
      return routines.value
    }

    if (import.meta.client && !navigator.onLine) {
      error.value = null
      return routines.value
    }

    loading.value = true
    error.value = null
    try {
      const { data, error: fetchError } = await supabase
        .from('rotinas_veiculo')
        .select('*')
        .eq('user_id', uid)
        .eq('veiculo_id', vehicleId)
        .order('ordem', { ascending: true })
        .order('created_at', { ascending: true })

      if (fetchError) {
        throw fetchError
      }

      const list = data ?? []
      routines.value = list
      loadedVehicleId.value = vehicleId
      writeRoutinesCache(uid, vehicleId, list)
      return list
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao carregar rotinas.'
      return routines.value
    } finally {
      loading.value = false
    }
  }

  async function applyDefaultRoutines(
    vehicle: RoutineVehicleContext & { id: string },
  ): Promise<VehicleRoutineRecord[]> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const existing = await fetchRoutines(vehicle.id, true)
    if (existing.length > 0) {
      return existing
    }

    const today = getTodayIsoLocal()
    const presets = getDefaultRoutinePresets(vehicle).map((preset) => ({
      user_id: uid,
      veiculo_id: vehicle.id,
      codigo: preset.codigo,
      titulo: preset.titulo,
      descricao: preset.descricao,
      intervalo_dias: preset.intervalo_dias,
      intervalo_recomendado_dias: preset.intervalo_recomendado_dias,
      dica_recomendacao: preset.dica_recomendacao,
      ultima_verificacao_em: today,
      notificar_push: true,
      ativo: true,
      ordem: preset.ordem,
    }))

    const { error: insertError } = await supabase.from('rotinas_veiculo').insert(presets)
    if (insertError) {
      throw insertError
    }

    return await fetchRoutines(vehicle.id, true)
  }

  async function createRoutine(
    vehicleId: string,
    input: VehicleRoutineInput,
  ): Promise<VehicleRoutineRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const nextOrder =
      routines.value.reduce((max, item) => Math.max(max, item.ordem), 0) + 1

    const { data, error: insertError } = await supabase
      .from('rotinas_veiculo')
      .insert({
        user_id: uid,
        veiculo_id: vehicleId,
        codigo: input.codigo || 'custom',
        titulo: input.titulo.trim(),
        descricao: input.descricao?.trim() || null,
        intervalo_dias: Math.min(365, Math.max(1, Math.round(input.intervalo_dias))),
        intervalo_recomendado_dias: input.intervalo_recomendado_dias,
        dica_recomendacao: input.dica_recomendacao?.trim() || null,
        ultima_verificacao_em: input.ultima_verificacao_em || getTodayIsoLocal(),
        notificar_push: input.notificar_push,
        ativo: input.ativo,
        ordem: nextOrder,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível criar rotina.')
    }

    await fetchRoutines(vehicleId, true)
    return data
  }

  async function updateRoutine(
    routineId: string,
    vehicleId: string,
    patch: Partial<VehicleRoutineInput>,
  ): Promise<VehicleRoutineRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const payload: Database['public']['Tables']['rotinas_veiculo']['Update'] = {
      ...(patch.titulo !== undefined ? { titulo: patch.titulo.trim() } : {}),
      ...(patch.descricao !== undefined
        ? { descricao: patch.descricao?.trim() || null }
        : {}),
      ...(patch.intervalo_dias !== undefined
        ? { intervalo_dias: Math.min(365, Math.max(1, Math.round(patch.intervalo_dias))) }
        : {}),
      ...(patch.intervalo_recomendado_dias !== undefined
        ? { intervalo_recomendado_dias: patch.intervalo_recomendado_dias }
        : {}),
      ...(patch.dica_recomendacao !== undefined
        ? { dica_recomendacao: patch.dica_recomendacao?.trim() || null }
        : {}),
      ...(patch.ultima_verificacao_em !== undefined
        ? { ultima_verificacao_em: patch.ultima_verificacao_em }
        : {}),
      ...(patch.notificar_push !== undefined ? { notificar_push: patch.notificar_push } : {}),
      ...(patch.ativo !== undefined ? { ativo: patch.ativo } : {}),
    }

    const { data, error: updateError } = await supabase
      .from('rotinas_veiculo')
      .update(payload)
      .eq('id', routineId)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar rotina.')
    }

    await fetchRoutines(vehicleId, true)
    return data
  }

  async function markRoutineCheckedToday(
    routineId: string,
    vehicleId: string,
  ): Promise<VehicleRoutineRecord> {
    return await updateRoutine(routineId, vehicleId, {
      ultima_verificacao_em: getTodayIsoLocal(),
    })
  }

  async function deleteRoutine(routine: VehicleRoutineRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('rotinas_veiculo')
      .delete()
      .eq('id', routine.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchRoutines(routine.veiculo_id, true)
  }

  return {
    routines,
    loadedVehicleId,
    loading,
    error,
    hydrateRoutinesFromCache,
    fetchRoutines,
    applyDefaultRoutines,
    createRoutine,
    updateRoutine,
    markRoutineCheckedToday,
    deleteRoutine,
  }
}

