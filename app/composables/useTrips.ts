import type { Database } from '~/types/database.types'
import {
  getDefaultChecklistPreset,
  type TripChecklistCategory,
  type TripChecklistRecord,
  type TripRecord,
  type TripStopRecord,
  type TripStopType,
} from '~/utils/tripHelpers'

const TRIPS_CACHE_PREFIX = 'meus_veiculos:cache:trips:'

function readTripsCache(uid: string, vehicleId: string): TripRecord[] | null {
  if (!import.meta.client || !uid || !vehicleId) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${TRIPS_CACHE_PREFIX}${uid}:${vehicleId}`)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TripRecord[]) : null
  } catch {
    return null
  }
}

function writeTripsCache(uid: string, vehicleId: string, list: TripRecord[]) {
  if (!import.meta.client || !uid || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`${TRIPS_CACHE_PREFIX}${uid}:${vehicleId}`, JSON.stringify(list))
  } catch {
    // Ignora falha de quota
  }
}

async function tryGetBrowserCoordinates(): Promise<{ latitude: number; longitude: number } | null> {
  if (!import.meta.client || !('geolocation' in navigator)) {
    return null
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        })
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 60_000 },
    )
  })
}

export function useTrips() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { activeVehicle } = useActiveVehicle()

  const trips = useState<TripRecord[]>('trips:list', () => [])
  const loadedVehicleId = useState<string | null>('trips:loaded-vehicle-id', () => null)
  const stopsByTrip = useState<Record<string, TripStopRecord[]>>('trips:stops-by-trip', () => ({}))
  const checklistsByTrip = useState<Record<string, TripChecklistRecord[]>>(
    'trips:checklists-by-trip',
    () => ({}),
  )
  const loading = useState<boolean>('trips:loading', () => false)
  const loadingDetails = useState<boolean>('trips:loading-details', () => false)
  const error = useState<string | null>('trips:error', () => null)

  const activeTrip = computed<TripRecord | null>(() => {
    const vid = activeVehicle.value?.id
    if (!vid) {
      return null
    }
    return (
      trips.value.find((t) => t.veiculo_id === vid && t.status === 'em_andamento') ?? null
    )
  })

  async function fetchTrips(vehicleId = activeVehicle.value?.id, force = false): Promise<TripRecord[]> {
    const uid = userId.value
    if (!uid || !vehicleId) {
      trips.value = []
      loadedVehicleId.value = null
      return []
    }

    if (loadedVehicleId.value !== vehicleId) {
      const cached = readTripsCache(uid, vehicleId)
      if (cached) {
        trips.value = cached
        loadedVehicleId.value = vehicleId
      }
    } else if (!force) {
      return trips.value
    }

    if (import.meta.client && !navigator.onLine) {
      error.value = null
      return trips.value
    }

    loading.value = true
    error.value = null
    try {
      const { data, error: queryError } = await supabase
        .from('viagens')
        .select('*')
        .eq('user_id', uid)
        .eq('veiculo_id', vehicleId)
        .order('created_at', { ascending: false })

      if (queryError) {
        throw queryError
      }

      const rows = data ?? []
      trips.value = rows
      loadedVehicleId.value = vehicleId
      writeTripsCache(uid, vehicleId, rows)
      return rows
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao carregar viagens.'
      return trips.value
    } finally {
      loading.value = false
    }
  }

  async function fetchTripDetails(tripId: string): Promise<void> {
    const uid = userId.value
    if (!uid || !tripId) {
      return
    }
    if (import.meta.client && !navigator.onLine) {
      return
    }

    loadingDetails.value = true
    error.value = null
    try {
      const [stopsRes, checkRes] = await Promise.all([
        supabase
          .from('paradas_viagem')
          .select('*')
          .eq('user_id', uid)
          .eq('viagem_id', tripId)
          .order('ordem', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('checklists')
          .select('*')
          .eq('user_id', uid)
          .eq('viagem_id', tripId)
          .order('concluido', { ascending: true })
          .order('ordem', { ascending: true })
          .order('created_at', { ascending: true }),
      ])

      if (stopsRes.error) {
        throw stopsRes.error
      }
      if (checkRes.error) {
        throw checkRes.error
      }

      stopsByTrip.value = {
        ...stopsByTrip.value,
        [tripId]: stopsRes.data ?? [],
      }
      checklistsByTrip.value = {
        ...checklistsByTrip.value,
        [tripId]: checkRes.data ?? [],
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Erro ao carregar detalhes da viagem.'
    } finally {
      loadingDetails.value = false
    }
  }

  async function createTrip(params: {
    veiculoId: string
    vehicleType: string
    titulo: string
    origem?: string | null
    destino?: string | null
    kmEstimado?: number | null
    observacoes?: string | null
    includeDefaultChecklist?: boolean
  }): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data: created, error: insertError } = await supabase
      .from('viagens')
      .insert({
        user_id: uid,
        veiculo_id: params.veiculoId,
        titulo: params.titulo.trim(),
        origem: params.origem?.trim() || null,
        destino: params.destino?.trim() || null,
        km_estimado: params.kmEstimado ?? null,
        observacoes: params.observacoes?.trim() || null,
        status: 'planejada',
      })
      .select('*')
      .single()

    if (insertError || !created) {
      throw insertError ?? new Error('Não foi possível criar a viagem.')
    }

    if (params.includeDefaultChecklist) {
      const preset = getDefaultChecklistPreset(params.vehicleType)
      await supabase.from('checklists').insert(
        preset.map((item) => ({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          categoria: item.categoria,
          titulo: item.titulo,
          ordem: item.ordem,
          concluido: false,
        })),
      )
    }

    await fetchTrips(params.veiculoId, true)
    await fetchTripDetails(created.id)
    return created
  }

  async function startTrip(trip: TripRecord, odoInicio?: number | null): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: updateError } = await supabase
      .from('viagens')
      .update({
        status: 'em_andamento',
        data_inicio: trip.data_inicio ?? new Date().toISOString(),
        odo_inicio: odoInicio ?? trip.odo_inicio ?? null,
      })
      .eq('id', trip.id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError) {
      if ((updateError as { code?: string }).code === '23505') {
        throw new Error('Já existe outra viagem em andamento para este veículo. Conclua-a antes de iniciar outra.')
      }
      throw updateError
    }

    await fetchTrips(trip.veiculo_id, true)
    return data
  }

  async function finishTrip(trip: TripRecord, odoFim?: number | null): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { data, error: updateError } = await supabase
      .from('viagens')
      .update({
        status: 'concluida',
        data_fim: new Date().toISOString(),
        odo_fim: odoFim ?? trip.odo_fim ?? null,
      })
      .eq('id', trip.id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível concluir a viagem.')
    }

    await fetchTrips(trip.veiculo_id, true)
    return data
  }

  async function deleteTrip(trip: TripRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('viagens')
      .delete()
      .eq('id', trip.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchTrips(trip.veiculo_id, true)
  }

  async function addStop(params: {
    trip: TripRecord
    titulo: string
    tipo: TripStopType
    kmPrevisto?: number | null
    observacoes?: string | null
  }): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const currentStops = stopsByTrip.value[params.trip.id] ?? []
    const nextOrder = currentStops.length + 1

    const { error: insertError } = await supabase.from('paradas_viagem').insert({
      user_id: uid,
      veiculo_id: params.trip.veiculo_id,
      viagem_id: params.trip.id,
      ordem: nextOrder,
      titulo: params.titulo.trim(),
      tipo: params.tipo,
      km_previsto: params.kmPrevisto ?? null,
      observacoes: params.observacoes?.trim() || null,
    })

    if (insertError) {
      throw insertError
    }

    await fetchTripDetails(params.trip.id)
  }

  async function toggleStopCheckin(
    stop: TripStopRecord,
    odoKm?: number | null,
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const isCheckingIn = !stop.checkin_em
    const coords = isCheckingIn ? await tryGetBrowserCoordinates() : null

    const { error: updateError } = await supabase
      .from('paradas_viagem')
      .update({
        checkin_em: isCheckingIn ? new Date().toISOString() : null,
        checkin_odo_km: isCheckingIn ? (odoKm ?? stop.checkin_odo_km ?? null) : null,
        latitude: isCheckingIn ? (coords?.latitude ?? null) : null,
        longitude: isCheckingIn ? (coords?.longitude ?? null) : null,
      })
      .eq('id', stop.id)
      .eq('user_id', uid)

    if (updateError) {
      throw updateError
    }

    await fetchTripDetails(stop.viagem_id)
  }

  async function deleteStop(stop: TripStopRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('paradas_viagem')
      .delete()
      .eq('id', stop.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchTripDetails(stop.viagem_id)
  }

  async function addChecklistItem(params: {
    trip: TripRecord
    titulo: string
    categoria: TripChecklistCategory
  }): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const currentItems = checklistsByTrip.value[params.trip.id] ?? []
    const { error: insertError } = await supabase.from('checklists').insert({
      user_id: uid,
      veiculo_id: params.trip.veiculo_id,
      viagem_id: params.trip.id,
      categoria: params.categoria,
      titulo: params.titulo.trim(),
      concluido: false,
      ordem: currentItems.length + 1,
    })

    if (insertError) {
      throw insertError
    }

    await fetchTripDetails(params.trip.id)
  }

  async function applyDefaultChecklistPreset(trip: TripRecord, vehicleType: string): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const preset = getDefaultChecklistPreset(vehicleType)
    const currentCount = (checklistsByTrip.value[trip.id] ?? []).length

    const { error: insertError } = await supabase.from('checklists').insert(
      preset.map((item, idx) => ({
        user_id: uid,
        veiculo_id: trip.veiculo_id,
        viagem_id: trip.id,
        categoria: item.categoria,
        titulo: item.titulo,
        concluido: false,
        ordem: currentCount + idx + 1,
      })),
    )

    if (insertError) {
      throw insertError
    }

    await fetchTripDetails(trip.id)
  }

  async function toggleChecklistItem(item: TripChecklistRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: updateError } = await supabase
      .from('checklists')
      .update({ concluido: !item.concluido })
      .eq('id', item.id)
      .eq('user_id', uid)

    if (updateError) {
      throw updateError
    }

    await fetchTripDetails(item.viagem_id)
  }

  async function deleteChecklistItem(item: TripChecklistRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteError } = await supabase
      .from('checklists')
      .delete()
      .eq('id', item.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchTripDetails(item.viagem_id)
  }

  return {
    trips: readonly(trips),
    activeTrip,
    stopsByTrip: readonly(stopsByTrip),
    checklistsByTrip: readonly(checklistsByTrip),
    loading: readonly(loading),
    loadingDetails: readonly(loadingDetails),
    error: readonly(error),
    fetchTrips,
    fetchTripDetails,
    createTrip,
    startTrip,
    finishTrip,
    deleteTrip,
    addStop,
    toggleStopCheckin,
    deleteStop,
    addChecklistItem,
    applyDefaultChecklistPreset,
    toggleChecklistItem,
    deleteChecklistItem,
  }
}

