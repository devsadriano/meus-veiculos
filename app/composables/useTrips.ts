import type { Database } from '~/types/database.types'
import {
  getDefaultChecklistPreset,
  groupStopsByDay,
  type TripChecklistCategory,
  type TripChecklistRecord,
  type TripExpenseCategory,
  type TripExpenseRecord,
  type TripPhotoRecord,
  type TripRecord,
  type TripStopRecord,
  type TripStopType,
} from '~/utils/tripHelpers'

const TRIPS_CACHE_PREFIX = 'meus_veiculos:cache:trips:'
const STORAGE_BUCKET = 'viagens-fotos'

export interface InitialTripStopInput {
  titulo: string
  tipo: TripStopType
  diaNumero: number
  kmPrevisto?: number | null
  localBusca?: string | null
  observacoes?: string | null
}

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
  const { isOnline } = useNetworkStatus()
  const { uploadTripPhoto, enqueueStopCheckin, enqueueTripPhoto } = useTripQueue()

  const trips = useState<TripRecord[]>('trips:list', () => [])
  const loadedVehicleId = useState<string | null>('trips:loaded-vehicle-id', () => null)
  const stopsByTrip = useState<Record<string, TripStopRecord[]>>('trips:stops-by-trip', () => ({}))
  const checklistsByTrip = useState<Record<string, TripChecklistRecord[]>>(
    'trips:checklists-by-trip',
    () => ({}),
  )
  const photosByTrip = useState<Record<string, TripPhotoRecord[]>>('trips:photos-by-trip', () => ({}))
  const expensesByTrip = useState<Record<string, TripExpenseRecord[]>>(
    'trips:expenses-by-trip',
    () => ({}),
  )
  const signedPhotoUrls = useState<Record<string, string>>('trips:signed-photo-urls', () => ({}))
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

  async function hydrateSignedUrls(photos: TripPhotoRecord[]) {
    const paths = photos.map((p) => p.foto_url).filter((p) => p && !signedPhotoUrls.value[p])
    if (paths.length === 0) {
      return
    }
    try {
      const { data } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrls(paths, 1800)
      if (!data) {
        return
      }
      const next = { ...signedPhotoUrls.value }
      for (const item of data) {
        if (item.path && item.signedUrl) {
          next[item.path] = item.signedUrl
        }
      }
      signedPhotoUrls.value = next
    } catch {
      // Ignora erro pontual ao gerar URLs assinadas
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
      const [stopsRes, checkRes, photosRes, expensesRes] = await Promise.all([
        supabase
          .from('paradas_viagem')
          .select('*')
          .eq('user_id', uid)
          .eq('viagem_id', tripId)
          .order('dia_numero', { ascending: true })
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
        supabase
          .from('fotos_viagem')
          .select('*')
          .eq('user_id', uid)
          .eq('viagem_id', tripId)
          .order('capturada_em', { ascending: true }),
        supabase
          .from('gastos_viagem')
          .select('*')
          .eq('user_id', uid)
          .eq('viagem_id', tripId)
          .order('data_hora', { ascending: false }),
      ])

      if (stopsRes.error) {
        throw stopsRes.error
      }
      if (checkRes.error) {
        throw checkRes.error
      }

      const photoRows = photosRes.error ? [] : (photosRes.data ?? [])
      const expenseRows = expensesRes.error ? [] : (expensesRes.data ?? [])

      stopsByTrip.value = {
        ...stopsByTrip.value,
        [tripId]: stopsRes.data ?? [],
      }
      checklistsByTrip.value = {
        ...checklistsByTrip.value,
        [tripId]: checkRes.data ?? [],
      }
      photosByTrip.value = {
        ...photosByTrip.value,
        [tripId]: photoRows,
      }
      expensesByTrip.value = {
        ...expensesByTrip.value,
        [tripId]: expenseRows,
      }

      if (photoRows.length > 0) {
        await hydrateSignedUrls(photoRows)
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
    initialStops?: InitialTripStopInput[]
    replaceAutoEndpoints?: boolean
    customChecklist?: Array<{ categoria: TripChecklistCategory; titulo: string }>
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

    const extraStops = (params.initialStops ?? []).filter((s) => s.titulo.trim().length > 0)
    const stopsToInsert: Array<{
      user_id: string
      veiculo_id: string
      viagem_id: string
      ordem: number
      dia_numero: number
      titulo: string
      tipo: TripStopType
      km_previsto: number | null
      local_busca: string | null
      observacoes: string | null
    }> = []

    if (params.replaceAutoEndpoints && extraStops.length > 0) {
      let orderIdx = 1
      for (const item of extraStops) {
        const day = item.diaNumero >= 1 ? item.diaNumero : 1
        stopsToInsert.push({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          ordem: orderIdx++,
          dia_numero: day,
          titulo: item.titulo.trim(),
          tipo: item.tipo,
          km_previsto: item.kmPrevisto ?? null,
          local_busca: item.localBusca?.trim() || null,
          observacoes: item.observacoes?.trim() || null,
        })
      }
    } else if (created.origem || extraStops.length > 0 || created.destino) {
      let orderIdx = 1
      if (created.origem) {
        stopsToInsert.push({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          ordem: orderIdx++,
          dia_numero: 1,
          titulo: created.origem,
          tipo: 'saida',
          km_previsto: 0,
          local_busca: null,
          observacoes: null,
        })
      }

      let maxDay = 1
      for (const item of extraStops) {
        const day = item.diaNumero >= 1 ? item.diaNumero : 1
        maxDay = Math.max(maxDay, day)
        stopsToInsert.push({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          ordem: orderIdx++,
          dia_numero: day,
          titulo: item.titulo.trim(),
          tipo: item.tipo,
          km_previsto: item.kmPrevisto ?? null,
          local_busca: item.localBusca?.trim() || null,
          observacoes: item.observacoes?.trim() || null,
        })
      }

      if (created.destino) {
        stopsToInsert.push({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          ordem: orderIdx++,
          dia_numero: maxDay,
          titulo: created.destino,
          tipo: 'chegada',
          km_previsto: created.km_estimado ?? null,
          local_busca: null,
          observacoes: null,
        })
      }
    }

    const parallelOps: PromiseLike<unknown>[] = []
    if (stopsToInsert.length > 0) {
      parallelOps.push(supabase.from('paradas_viagem').insert(stopsToInsert))
    }

    const validCustomChecklist = (params.customChecklist ?? []).filter(
      (item) => item.titulo.trim().length > 0,
    )

    if (validCustomChecklist.length > 0) {
      parallelOps.push(
        supabase.from('checklists').insert(
          validCustomChecklist.map((item, idx) => ({
            user_id: uid,
            veiculo_id: params.veiculoId,
            viagem_id: created.id,
            categoria: item.categoria,
            titulo: item.titulo.trim(),
            ordem: idx + 1,
            concluido: false,
          })),
        ),
      )
    } else if (params.includeDefaultChecklist) {
      const preset = getDefaultChecklistPreset(params.vehicleType)
      parallelOps.push(
        supabase.from('checklists').insert(
          preset.map((item) => ({
            user_id: uid,
            veiculo_id: params.veiculoId,
            viagem_id: created.id,
            categoria: item.categoria,
            titulo: item.titulo,
            ordem: item.ordem,
            concluido: false,
          })),
        ),
      )
    }

    if (parallelOps.length > 0) {
      await Promise.all(parallelOps)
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
        throw new Error(
          'Já existe outra viagem em andamento para este veículo. Conclua-a antes de iniciar outra.',
        )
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

    try {
      const folder = `${uid}/${trip.id}`
      const { data: files } = await supabase.storage.from(STORAGE_BUCKET).list(folder)
      if (files && files.length > 0) {
        const paths = files.map((f) => `${folder}/${f.name}`)
        await supabase.storage.from(STORAGE_BUCKET).remove(paths)
      }
    } catch {
      // Não bloqueia exclusão se não houver fotos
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
    diaNumero?: number
    kmPrevisto?: number | null
    localBusca?: string | null
    observacoes?: string | null
  }): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const currentStops = stopsByTrip.value[params.trip.id] ?? []
    const nextOrder =
      currentStops.reduce((max, s) => Math.max(max, s.ordem), 0) + 1

    const { error: insertError } = await supabase.from('paradas_viagem').insert({
      user_id: uid,
      veiculo_id: params.trip.veiculo_id,
      viagem_id: params.trip.id,
      ordem: nextOrder,
      dia_numero: params.diaNumero && params.diaNumero >= 1 ? params.diaNumero : 1,
      titulo: params.titulo.trim(),
      tipo: params.tipo,
      km_previsto: params.kmPrevisto ?? null,
      local_busca: params.localBusca?.trim() || null,
      observacoes: params.observacoes?.trim() || null,
    })

    if (insertError) {
      throw insertError
    }

    await fetchTripDetails(params.trip.id)
  }

  async function updateStop(
    stop: TripStopRecord,
    updates: {
      titulo: string
      tipo: TripStopType
      diaNumero: number
      kmPrevisto?: number | null
      localBusca?: string | null
      observacoes?: string | null
    },
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: updateError } = await supabase
      .from('paradas_viagem')
      .update({
        titulo: updates.titulo.trim(),
        tipo: updates.tipo,
        dia_numero: updates.diaNumero >= 1 ? updates.diaNumero : 1,
        km_previsto: updates.kmPrevisto ?? null,
        local_busca: updates.localBusca?.trim() || null,
        observacoes: updates.observacoes?.trim() || null,
      })
      .eq('id', stop.id)
      .eq('user_id', uid)

    if (updateError) {
      throw updateError
    }

    await fetchTripDetails(stop.viagem_id)
  }

  async function reorderStopInDay(
    tripId: string,
    stopId: string,
    direction: 'up' | 'down',
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      return
    }
    const allStops = stopsByTrip.value[tripId] ?? []
    const target = allStops.find((s) => s.id === stopId)
    if (!target) {
      return
    }

    const dayGroup = groupStopsByDay(allStops).find((g) => g.dayNumber === target.dia_numero)
    if (!dayGroup) {
      return
    }

    const idx = dayGroup.stops.findIndex((s) => s.id === stopId)
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (idx === -1 || swapIdx < 0 || swapIdx >= dayGroup.stops.length) {
      return
    }

    const reordered = dayGroup.stops.slice()
    const [moved] = reordered.splice(idx, 1)
    if (!moved) {
      return
    }
    reordered.splice(swapIdx, 0, moved)

    await Promise.all(
      reordered.map((item, pos) =>
        supabase
          .from('paradas_viagem')
          .update({ ordem: pos + 1 })
          .eq('id', item.id)
          .eq('user_id', uid),
      ),
    )

    await fetchTripDetails(tripId)
  }

  async function toggleStopCheckin(
    stop: TripStopRecord,
    options?: {
      odoKm?: number | null
      photoBlob?: Blob | null
      legenda?: string | null
      capturadaEm?: Date | null
      exifGps?: { latitude: number; longitude: number } | null
    },
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const isCheckingIn = !stop.checkin_em
    const nowIso = new Date().toISOString()

    if (!isCheckingIn) {
      const { error: updateError } = await supabase
        .from('paradas_viagem')
        .update({
          checkin_em: null,
          checkin_odo_km: null,
          latitude: null,
          longitude: null,
        })
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updateError) {
        throw updateError
      }
      await fetchTripDetails(stop.viagem_id)
      return { queuedOffline: false }
    }

    const coords = options?.exifGps ?? (await tryGetBrowserCoordinates())
    const odoVal = options?.odoKm ?? stop.checkin_odo_km ?? null
    const photoBlob = options?.photoBlob ?? null
    const legenda = options?.legenda?.trim() || `Check-in: ${stop.titulo}`
    const capturadaIso = options?.capturadaEm ? options.capturadaEm.toISOString() : nowIso

    if (!isOnline.value) {
      await enqueueStopCheckin({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        checkinEm: nowIso,
        checkinOdoKm: odoVal,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        photoBlob,
        legenda: photoBlob ? legenda : null,
        capturadaEm: photoBlob ? capturadaIso : null,
      })
      return { queuedOffline: true }
    }

    try {
      const { error: updateError } = await supabase
        .from('paradas_viagem')
        .update({
          checkin_em: nowIso,
          checkin_odo_km: odoVal,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
        })
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updateError) {
        throw updateError
      }

      if (photoBlob) {
        const photoId = crypto.randomUUID()
        const fotoUrl = await uploadTripPhoto(uid, stop.viagem_id, photoId, photoBlob)
        const { error: photoErr } = await supabase.from('fotos_viagem').insert({
          id: photoId,
          user_id: uid,
          veiculo_id: stop.veiculo_id,
          viagem_id: stop.viagem_id,
          parada_id: stop.id,
          foto_url: fotoUrl,
          legenda,
          capturada_em: capturadaIso,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
        })
        if (photoErr) {
          throw photoErr
        }
      }

      await fetchTripDetails(stop.viagem_id)
      return { queuedOffline: false }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha de conexão no check-in.'
      await enqueueStopCheckin({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        checkinEm: nowIso,
        checkinOdoKm: odoVal,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        photoBlob,
        legenda: photoBlob ? legenda : null,
        capturadaEm: photoBlob ? capturadaIso : null,
        lastError: message,
      })
      return { queuedOffline: true }
    }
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

  async function addTripPhotos(params: {
    trip: TripRecord
    paradaId?: string | null
    photos: Array<{
      blob: Blob
      legenda?: string | null
      capturadaEm: Date
      gps: { latitude: number; longitude: number } | null
    }>
  }): Promise<{ uploaded: number; queued: number }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    let uploaded = 0
    let queued = 0

    for (const item of params.photos) {
      const capturadaIso = item.capturadaEm.toISOString()
      const legenda = item.legenda?.trim() || null
      const lat = item.gps?.latitude ?? null
      const lng = item.gps?.longitude ?? null

      if (!isOnline.value) {
        await enqueueTripPhoto({
          veiculoId: params.trip.veiculo_id,
          viagemId: params.trip.id,
          paradaId: params.paradaId ?? null,
          photoBlob: item.blob,
          legenda,
          capturadaEm: capturadaIso,
          latitude: lat,
          longitude: lng,
        })
        queued += 1
        continue
      }

      try {
        const photoId = crypto.randomUUID()
        const fotoUrl = await uploadTripPhoto(uid, params.trip.id, photoId, item.blob)
        const { error: insertErr } = await supabase.from('fotos_viagem').insert({
          id: photoId,
          user_id: uid,
          veiculo_id: params.trip.veiculo_id,
          viagem_id: params.trip.id,
          parada_id: params.paradaId ?? null,
          foto_url: fotoUrl,
          legenda,
          capturada_em: capturadaIso,
          latitude: lat,
          longitude: lng,
        })
        if (insertErr) {
          throw insertErr
        }
        uploaded += 1
      } catch (err) {
        await enqueueTripPhoto({
          veiculoId: params.trip.veiculo_id,
          viagemId: params.trip.id,
          paradaId: params.paradaId ?? null,
          photoBlob: item.blob,
          legenda,
          capturadaEm: capturadaIso,
          latitude: lat,
          longitude: lng,
          lastError: err instanceof Error ? err.message : 'Erro ao enviar foto.',
        })
        queued += 1
      }
    }

    if (uploaded > 0) {
      await fetchTripDetails(params.trip.id)
    }

    return { uploaded, queued }
  }

  async function deleteTripPhoto(photo: TripPhotoRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    try {
      await supabase.storage.from(STORAGE_BUCKET).remove([photo.foto_url])
    } catch {
      // Não bloqueia remoção do registro
    }

    const { error: deleteErr } = await supabase
      .from('fotos_viagem')
      .delete()
      .eq('id', photo.id)
      .eq('user_id', uid)

    if (deleteErr) {
      throw deleteErr
    }

    await fetchTripDetails(photo.viagem_id)
  }

  async function addTripExpense(params: {
    trip: TripRecord
    categoria: TripExpenseCategory
    descricao: string
    valor: number
    observacoes?: string | null
  }): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: insertErr } = await supabase.from('gastos_viagem').insert({
      user_id: uid,
      veiculo_id: params.trip.veiculo_id,
      viagem_id: params.trip.id,
      categoria: params.categoria,
      descricao: params.descricao.trim(),
      valor: Number(params.valor.toFixed(2)),
      data_hora: new Date().toISOString(),
      observacoes: params.observacoes?.trim() || null,
    })

    if (insertErr) {
      throw insertErr
    }

    await fetchTripDetails(params.trip.id)
  }

  async function deleteTripExpense(expense: TripExpenseRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: deleteErr } = await supabase
      .from('gastos_viagem')
      .delete()
      .eq('id', expense.id)
      .eq('user_id', uid)

    if (deleteErr) {
      throw deleteErr
    }

    await fetchTripDetails(expense.viagem_id)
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
    photosByTrip: readonly(photosByTrip),
    expensesByTrip: readonly(expensesByTrip),
    signedPhotoUrls: readonly(signedPhotoUrls),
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
    updateStop,
    reorderStopInDay,
    toggleStopCheckin,
    deleteStop,
    addTripPhotos,
    deleteTripPhoto,
    addTripExpense,
    deleteTripExpense,
    addChecklistItem,
    applyDefaultChecklistPreset,
    toggleChecklistItem,
    deleteChecklistItem,
  }
}
