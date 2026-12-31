import {
  inferBrazilTimezoneIana,
  resolveStopStatus,
  type TripStopBinding,
  type TripStopStatus,
  type TripTerrainProfile,
} from '~/utils/tripDynamics'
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
import {
  inferLegacyStopSchedule,
  inferLegacyTripDates,
} from '~/utils/tripBackfill'
import { parseGoogleMapsDirectionsUrl } from '~/utils/tripOfflineGps'
import type { TripRouteConditionsReport } from '~/utils/tripRouteConditions'

const TRIPS_CACHE_PREFIX = 'meus_veiculos:cache:trips:'
const TRIP_STORY_FALLBACK_PREFIX = 'meus-veiculos:trip-story-fallback:'
const STORAGE_BUCKET = 'viagens-fotos'

interface TripStoryFallbackStore {
  relatosByStop: Record<string, string>
  storiesByTrip: Record<string, string>
}

function readTripStoryFallback(uid: string): TripStoryFallbackStore {
  const empty: TripStoryFallbackStore = { relatosByStop: {}, storiesByTrip: {} }
  if (!import.meta.client || !uid) {
    return empty
  }
  try {
    const raw = localStorage.getItem(`${TRIP_STORY_FALLBACK_PREFIX}${uid}`)
    if (!raw) {
      return empty
    }
    const parsed = JSON.parse(raw) as Partial<TripStoryFallbackStore>
    return {
      relatosByStop: parsed?.relatosByStop && typeof parsed.relatosByStop === 'object' ? parsed.relatosByStop : {},
      storiesByTrip: parsed?.storiesByTrip && typeof parsed.storiesByTrip === 'object' ? parsed.storiesByTrip : {},
    }
  } catch {
    return empty
  }
}

function writeTripStoryFallback(uid: string, store: TripStoryFallbackStore) {
  if (!import.meta.client || !uid) {
    return
  }
  try {
    localStorage.setItem(`${TRIP_STORY_FALLBACK_PREFIX}${uid}`, JSON.stringify(store))
  } catch {
    // Ignora falha de quota
  }
}

function isMissingTripColumnError(err: unknown, columnName: string): boolean {
  if (!err || typeof err !== 'object') {
    return false
  }
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase()
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase()
  return (
    (code === '42703' || code === 'pgrst204' || msg.includes('column')) &&
    msg.includes(columnName.toLowerCase())
  )
}

export interface InitialTripStopInput {
  titulo: string
  tipo: TripStopType
  diaNumero: number
  dataPrevista?: string | null
  horarioPrevisto?: string | null
  kmPrevisto?: number | null
  localBusca?: string | null
  latitude?: number | null
  longitude?: number | null
  observacoes?: string | null
  tipoVinculo?: TripStopBinding | null
  tempoParadaMin?: number | null
  janelaFecha?: string | null
  compromissoAte?: string | null
  perfilTerreno?: TripTerrainProfile | null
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
  const {
    uploadTripPhoto,
    readCachedTripBundle,
    writeCachedTripBundle,
    deleteCachedTripBundle,
    enqueueStopCheckin,
    enqueueStopRelato,
    enqueueStopStatus,
    enqueueStopInsert,
    enqueueTripSettings,
    enqueueTripPhoto,
    enqueueChecklistToggle,
    enqueueTripExpense,
    enqueueTripLifecycle,
  } = useTripQueue()
  const { linkFuelEntryToStop } = useFuelQueue()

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
  const routeReportsByTrip = useState<Record<string, Record<string, TripRouteConditionsReport>>>(
    'trips:route-reports-by-trip',
    () => ({}),
  )
  const offlineReadyByTrip = useState<Record<string, boolean>>(
    'trips:offline-ready-by-trip',
    () => ({}),
  )
  const geocodingTripIds = useState<Record<string, boolean>>(
    'trips:geocoding-ids',
    () => ({}),
  )
  const signedPhotoUrls = useState<Record<string, string>>('trips:signed-photo-urls', () => ({}))
  const loading = useState<boolean>('trips:loading', () => false)
  const loadingDetails = useState<boolean>('trips:loading-details', () => false)
  const error = useState<string | null>('trips:error', () => null)

  function normalizeLabelForMatch(raw: string | null | undefined): string {
    if (!raw) {
      return ''
    }
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  }

  function resolveTripVehicleId(tripId: string, fallback?: string): string {
    if (fallback) {
      return fallback
    }
    const found = trips.value.find((t) => t.id === tripId)
    return found?.veiculo_id ?? activeVehicle.value?.id ?? ''
  }

  async function persistTripBundle(tripId: string, veiculoId?: string): Promise<void> {
    const uid = userId.value
    const vid = resolveTripVehicleId(tripId, veiculoId)
    if (!uid || !tripId || !vid) {
      return
    }
    await writeCachedTripBundle({
      userId: uid,
      tripId,
      veiculoId: vid,
      stops: stopsByTrip.value[tripId] ?? [],
      checklists: checklistsByTrip.value[tripId] ?? [],
      photos: photosByTrip.value[tripId] ?? [],
      expenses: expensesByTrip.value[tripId] ?? [],
      routeReports: routeReportsByTrip.value[tripId] ?? {},
      updatedAt: new Date().toISOString(),
    })
    offlineReadyByTrip.value = {
      ...offlineReadyByTrip.value,
      [tripId]: true,
    }
  }

  function hydrateTripsFromCache(vehicleId = activeVehicle.value?.id): TripRecord[] | null {
    const uid = userId.value
    if (!uid || !vehicleId) {
      return null
    }
    const cached = readTripsCache(uid, vehicleId)
    if (cached) {
      trips.value = cached
      loadedVehicleId.value = vehicleId
    }
    return cached
  }

  async function hydrateTripBundleFromCache(tripId: string): Promise<boolean> {
    const uid = userId.value
    if (!uid || !tripId) {
      return false
    }
    const bundle = await readCachedTripBundle(uid, tripId)
    if (!bundle) {
      return false
    }
    stopsByTrip.value = {
      ...stopsByTrip.value,
      [tripId]: bundle.stops ?? [],
    }
    checklistsByTrip.value = {
      ...checklistsByTrip.value,
      [tripId]: bundle.checklists ?? [],
    }
    photosByTrip.value = {
      ...photosByTrip.value,
      [tripId]: bundle.photos ?? [],
    }
    expensesByTrip.value = {
      ...expensesByTrip.value,
      [tripId]: bundle.expenses ?? [],
    }
    routeReportsByTrip.value = {
      ...routeReportsByTrip.value,
      [tripId]: bundle.routeReports ?? {},
    }
    offlineReadyByTrip.value = {
      ...offlineReadyByTrip.value,
      [tripId]: true,
    }
    return true
  }

  async function geocodeMissingStops(tripId: string, veiculoId: string, stopRows: TripStopRecord[]) {
    const uid = userId.value
    if (!uid || !import.meta.client || !navigator.onLine || geocodingTripIds.value[tripId]) {
      return
    }
    const missing = stopRows
      .filter((s) => (s.latitude == null || s.longitude == null) && (s.local_busca?.trim() || s.titulo?.trim()))
      .slice(0, 15)
    if (missing.length === 0) {
      return
    }

    geocodingTripIds.value = { ...geocodingTripIds.value, [tripId]: true }
    try {
      const response = await $fetch<{
        results: Array<{ id: string; latitude: number; longitude: number }>
      }>('/api/geocode-stops', {
        method: 'POST',
        body: {
          items: missing.map((s) => ({
            id: s.id,
            query: (s.local_busca?.trim() || s.titulo.trim()),
          })),
        },
      })
      const results = response?.results ?? []
      if (results.length === 0) {
        return
      }
      const byId = new Map(results.map((r) => [r.id, r]))
      await Promise.allSettled(
        results.map((r) =>
          supabase
            .from('paradas_viagem')
            .update({ latitude: r.latitude, longitude: r.longitude })
            .eq('id', r.id)
            .eq('user_id', uid),
        ),
      )

      const currentStops = stopsByTrip.value[tripId] ?? stopRows
      const updatedStops = currentStops.map((s) => {
        const hit = byId.get(s.id)
        return hit ? { ...s, latitude: hit.latitude, longitude: hit.longitude } : s
      })
      stopsByTrip.value = {
        ...stopsByTrip.value,
        [tripId]: updatedStops,
      }
      await persistTripBundle(tripId, veiculoId)
    } catch {
      // Geocodificação em segundo plano não deve bloquear o uso
    } finally {
      const next = { ...geocodingTripIds.value }
      delete next[tripId]
      geocodingTripIds.value = next
    }
  }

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

      let rows = (data ?? []).slice()
      const tripBackfillOps: PromiseLike<unknown>[] = []
      rows = rows.map((row) => {
        const patch = inferLegacyTripDates(row)
        if (!patch) {
          return row
        }
        tripBackfillOps.push(
          supabase
            .from('viagens')
            .update(patch)
            .eq('id', row.id)
            .eq('user_id', uid),
        )
        return {
          ...row,
          ...patch,
        }
      })
      if (tripBackfillOps.length > 0) {
        await Promise.allSettled(tripBackfillOps)
      }

      const storyFallback = readTripStoryFallback(uid)
      rows = rows.map((row) => {
        const localStory = storyFallback.storiesByTrip[row.id]
        if ((row.historia_gerada === undefined || row.historia_gerada === null) && localStory) {
          return { ...row, historia_gerada: localStory }
        }
        return row
      })

      trips.value = rows
      loadedVehicleId.value = vehicleId
      writeTripsCache(uid, vehicleId, rows)

      // Pré-carrega detalhes em segundo plano para viagens ativas/planejadas (uso offline em modo avião)
      if (import.meta.client && navigator.onLine) {
        const toPrefetch = rows
          .filter((r) => r.status === 'em_andamento' || r.status === 'planejada')
          .slice(0, 6)
        if (toPrefetch.length > 0) {
          void Promise.allSettled(
            toPrefetch.map((r) => fetchTripDetails(r.id, { silent: true })),
          )
        }
      }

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

  async function fetchTripDetails(
    tripId: string,
    options?: { silent?: boolean; skipGeocode?: boolean },
  ): Promise<void> {
    const uid = userId.value
    if (!uid || !tripId) {
      return
    }

    const hadInMemory = Boolean(stopsByTrip.value[tripId])
    if (!hadInMemory || !navigator.onLine) {
      await hydrateTripBundleFromCache(tripId)
    }

    if (import.meta.client && !navigator.onLine) {
      error.value = null
      return
    }

    if (!options?.silent) {
      loadingDetails.value = true
      error.value = null
    }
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
      let stopRows = (stopsRes.data ?? []).slice()

      const matchedTrip = trips.value.find((t) => t.id === tripId) ?? null
      if (matchedTrip) {
        const tripDatePatch = inferLegacyTripDates(matchedTrip)
        const effectiveTrip = tripDatePatch ? { ...matchedTrip, ...tripDatePatch } : matchedTrip
        if (tripDatePatch) {
          await supabase
            .from('viagens')
            .update(tripDatePatch)
            .eq('id', matchedTrip.id)
            .eq('user_id', uid)
          trips.value = trips.value.map((t) => (t.id === matchedTrip.id ? effectiveTrip : t))
          if (loadedVehicleId.value === effectiveTrip.veiculo_id) {
            writeTripsCache(uid, effectiveTrip.veiculo_id, trips.value)
          }
        }

        const stopBackfillOps: PromiseLike<unknown>[] = []
        stopRows = stopRows.map((stop) => {
          const patch = inferLegacyStopSchedule(effectiveTrip, stop, stopRows)
          if (!patch) {
            return stop
          }
          stopBackfillOps.push(
            supabase
              .from('paradas_viagem')
              .update(patch)
              .eq('id', stop.id)
              .eq('user_id', uid),
          )
          return {
            ...stop,
            ...patch,
          }
        })
        if (stopBackfillOps.length > 0) {
          await Promise.allSettled(stopBackfillOps)
        }
      }

      const storyFallback = readTripStoryFallback(uid)
      stopRows = stopRows.map((stop) => {
        const localRelato = storyFallback.relatosByStop[stop.id]
        if ((stop.relato === undefined || stop.relato === null) && localRelato) {
          return { ...stop, relato: localRelato }
        }
        return stop
      })

      stopsByTrip.value = {
        ...stopsByTrip.value,
        [tripId]: stopRows,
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

      const veiculoId = resolveTripVehicleId(tripId, stopRows[0]?.veiculo_id)
      await persistTripBundle(tripId, veiculoId)

      if (photoRows.length > 0) {
        await hydrateSignedUrls(photoRows)
      }

      if (!options?.skipGeocode && veiculoId) {
        void geocodeMissingStops(tripId, veiculoId, stopRows)
      }
    } catch (err) {
      if (!options?.silent) {
        error.value = err instanceof Error ? err.message : 'Erro ao carregar detalhes da viagem.'
      }
    } finally {
      if (!options?.silent) {
        loadingDetails.value = false
      }
    }
  }

  async function createTrip(params: {
    veiculoId: string
    vehicleType: string
    titulo: string
    origem?: string | null
    origemEndereco?: string | null
    origemCoords?: { latitude: number; longitude: number } | null
    destino?: string | null
    destinoEndereco?: string | null
    destinoCoords?: { latitude: number; longitude: number } | null
    dataPrevistaInicio?: string | null
    dataPrevistaFim?: string | null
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

    const plannedStart = params.dataPrevistaInicio?.trim() || null
    const plannedEnd = params.dataPrevistaFim?.trim() || null

    const { data: created, error: insertError } = await supabase
      .from('viagens')
      .insert({
        user_id: uid,
        veiculo_id: params.veiculoId,
        titulo: params.titulo.trim(),
        origem: params.origem?.trim() || null,
        destino: params.destino?.trim() || null,
        data_prevista_inicio: plannedStart,
        data_prevista_fim: plannedEnd,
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
      data_prevista: string | null
      horario_previsto: string | null
      titulo: string
      tipo: TripStopType
      km_previsto: number | null
      local_busca: string | null
      latitude: number | null
      longitude: number | null
      observacoes: string | null
      tipo_vinculo: TripStopBinding | null
      tempo_parada_min: number | null
      janela_fecha: string | null
      compromisso_ate: string | null
      perfil_terreno: TripTerrainProfile | null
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
          data_prevista: item.dataPrevista?.trim() || null,
          horario_previsto: item.horarioPrevisto?.trim() || null,
          titulo: item.titulo.trim(),
          tipo: item.tipo,
          km_previsto: item.kmPrevisto ?? null,
          local_busca: item.localBusca?.trim() || null,
          latitude: item.latitude ?? null,
          longitude: item.longitude ?? null,
          observacoes: item.observacoes?.trim() || null,
          tipo_vinculo: item.tipoVinculo ?? null,
          tempo_parada_min: item.tempoParadaMin ?? null,
          janela_fecha: item.janelaFecha?.trim() || null,
          compromisso_ate: item.compromissoAte?.trim() || null,
          perfil_terreno: item.perfilTerreno ?? null,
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
          data_prevista: plannedStart,
          horario_previsto: null,
          titulo: created.origem,
          tipo: 'saida',
          km_previsto: 0,
          local_busca: params.origemEndereco?.trim() || created.origem,
          latitude: params.origemCoords?.latitude ?? null,
          longitude: params.origemCoords?.longitude ?? null,
          observacoes: null,
          tipo_vinculo: null,
          tempo_parada_min: null,
          janela_fecha: null,
          compromisso_ate: null,
          perfil_terreno: null,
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
          data_prevista: item.dataPrevista?.trim() || null,
          horario_previsto: item.horarioPrevisto?.trim() || null,
          titulo: item.titulo.trim(),
          tipo: item.tipo,
          km_previsto: item.kmPrevisto ?? null,
          local_busca: item.localBusca?.trim() || null,
          latitude: item.latitude ?? null,
          longitude: item.longitude ?? null,
          observacoes: item.observacoes?.trim() || null,
          tipo_vinculo: item.tipoVinculo ?? null,
          tempo_parada_min: item.tempoParadaMin ?? null,
          janela_fecha: item.janelaFecha?.trim() || null,
          compromisso_ate: item.compromissoAte?.trim() || null,
          perfil_terreno: item.perfilTerreno ?? null,
        })
      }

      if (created.destino) {
        stopsToInsert.push({
          user_id: uid,
          veiculo_id: params.veiculoId,
          viagem_id: created.id,
          ordem: orderIdx++,
          dia_numero: maxDay,
          data_prevista: plannedEnd,
          horario_previsto: null,
          titulo: created.destino,
          tipo: 'chegada',
          km_previsto: created.km_estimado ?? null,
          local_busca: params.destinoEndereco?.trim() || created.destino,
          latitude: params.destinoCoords?.latitude ?? null,
          longitude: params.destinoCoords?.longitude ?? null,
          observacoes: null,
          tipo_vinculo: null,
          tempo_parada_min: null,
          janela_fecha: null,
          compromisso_ate: null,
          perfil_terreno: null,
        })
      }
    }

    const parallelOps: PromiseLike<unknown>[] = []
    if (stopsToInsert.length > 0) {
      parallelOps.push(
        (async () => {
          const { error: stopsErr } = await supabase
            .from('paradas_viagem')
            .insert(stopsToInsert)
          if (
            stopsErr &&
            (isMissingTripColumnError(stopsErr, 'tipo_vinculo') ||
              isMissingTripColumnError(stopsErr, 'tempo_parada_min') ||
              isMissingTripColumnError(stopsErr, 'janela_fecha') ||
              isMissingTripColumnError(stopsErr, 'compromisso_ate') ||
              isMissingTripColumnError(stopsErr, 'perfil_terreno'))
          ) {
            const baseStops = stopsToInsert.map(
              ({
                tipo_vinculo: _v,
                tempo_parada_min: _t,
                janela_fecha: _jf,
                compromisso_ate: _ca,
                perfil_terreno: _pt,
                ...rest
              }) => rest,
            )
            await supabase.from('paradas_viagem').insert(baseStops)
          }
        })(),
      )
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
    if (plannedStart && isOnline.value) {
      void $fetch('/api/push/check-vehicle', {
        method: 'POST',
        body: { vehicleId: params.veiculoId },
      }).catch(() => {})
    }
    return created
  }

  async function updateTrip(
    tripId: string,
    updates: {
      titulo: string
      origem?: string | null
      destino?: string | null
      dataPrevistaInicio?: string | null
      dataPrevistaFim?: string | null
      kmEstimado?: number | null
      observacoes?: string | null
      velocidadeMediaKmh?: number | null
      horaSaidaPadrao?: string | null
      evitarNoite?: boolean
      modoChuva?: boolean
    },
  ): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const plannedStart = updates.dataPrevistaInicio?.trim() || null
    const plannedEnd = updates.dataPrevistaFim?.trim() || null

    const updatePayload: Database['public']['Tables']['viagens']['Update'] = {
      titulo: updates.titulo.trim(),
      origem: updates.origem?.trim() || null,
      destino: updates.destino?.trim() || null,
      data_prevista_inicio: plannedStart,
      data_prevista_fim: plannedEnd,
      km_estimado: updates.kmEstimado ?? null,
      observacoes: updates.observacoes?.trim() || null,
    }
    if (updates.velocidadeMediaKmh !== undefined) {
      updatePayload.velocidade_media_kmh = updates.velocidadeMediaKmh
    }
    if (updates.horaSaidaPadrao !== undefined) {
      updatePayload.hora_saida_padrao = updates.horaSaidaPadrao?.trim() || null
    }
    if (updates.evitarNoite !== undefined) {
      updatePayload.evitar_noite = updates.evitarNoite
    }
    if (updates.modoChuva !== undefined) {
      updatePayload.modo_chuva = updates.modoChuva
    }

    const { data, error: updateError } = await supabase
      .from('viagens')
      .update(updatePayload)
      .eq('id', tripId)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar a viagem.')
    }

    await fetchTrips(data.veiculo_id, true)
    if (plannedStart && isOnline.value) {
      void $fetch('/api/push/check-vehicle', {
        method: 'POST',
        body: { vehicleId: data.veiculo_id },
      }).catch(() => {})
    }
    return data
  }

  async function markInitialDepartureStopDone(
    tripId: string,
    veiculoId: string,
    startIso: string,
    resolvedOdo: number | null,
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      return
    }
    if (!stopsByTrip.value[tripId]) {
      await hydrateTripBundleFromCache(tripId)
    }
    const stops = stopsByTrip.value[tripId] ?? []
    const depStop = stops.find(
      (s) => (s.dia_numero || 1) === 1 && s.tipo === 'saida' && resolveStopStatus(s) === 'pendente',
    )
    if (!depStop) {
      return
    }

    stopsByTrip.value = {
      ...stopsByTrip.value,
      [tripId]: stops.map((s) =>
        s.id === depStop.id
          ? {
              ...s,
              status_parada: 'concluida',
              checkin_em: startIso,
              checkin_odo_km: resolvedOdo,
            }
          : s,
      ),
    }
    await persistTripBundle(tripId, veiculoId)

    if (!isOnline.value) {
      await enqueueStopCheckin({
        veiculoId,
        viagemId: tripId,
        stopId: depStop.id,
        checkinEm: startIso,
        checkinOdoKm: resolvedOdo,
        latitude: depStop.latitude,
        longitude: depStop.longitude,
        photoBlob: null,
        legenda: null,
        capturadaEm: null,
      })
      return
    }

    try {
      const updatePayload: Database['public']['Tables']['paradas_viagem']['Update'] = {
        status_parada: 'concluida',
        checkin_em: startIso,
        checkin_odo_km: resolvedOdo,
      }
      let { error: updErr } = await supabase
        .from('paradas_viagem')
        .update(updatePayload)
        .eq('id', depStop.id)
        .eq('user_id', uid)

      if (updErr && isMissingTripColumnError(updErr, 'status_parada')) {
        delete updatePayload.status_parada
        const retryRes = await supabase
          .from('paradas_viagem')
          .update(updatePayload)
          .eq('id', depStop.id)
          .eq('user_id', uid)
        updErr = retryRes.error
      }
      if (updErr) {
        throw updErr
      }
    } catch (err) {
      await enqueueStopCheckin({
        veiculoId,
        viagemId: tripId,
        stopId: depStop.id,
        checkinEm: startIso,
        checkinOdoKm: resolvedOdo,
        latitude: depStop.latitude,
        longitude: depStop.longitude,
        photoBlob: null,
        legenda: null,
        capturadaEm: null,
        lastError: err instanceof Error ? err.message : 'Falha de conexão no check-in da saída.',
      })
    }
  }

  async function startTrip(trip: TripRecord, odoInicio?: number | null): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const startIso = trip.data_inicio ?? new Date().toISOString()
    const resolvedOdo = odoInicio ?? trip.odo_inicio ?? null
    const optimistic: TripRecord = {
      ...trip,
      status: 'em_andamento',
      data_inicio: startIso,
      odo_inicio: resolvedOdo,
    }

    if (!isOnline.value) {
      trips.value = trips.value.map((t) => (t.id === trip.id ? optimistic : t))
      writeTripsCache(uid, trip.veiculo_id, trips.value)
      await enqueueTripLifecycle({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        mode: 'start',
        odoKm: resolvedOdo,
        timestampIso: startIso,
      })
      await markInitialDepartureStopDone(trip.id, trip.veiculo_id, startIso, resolvedOdo)
      return optimistic
    }

    try {
      const { data, error: updateError } = await supabase
        .from('viagens')
        .update({
          status: 'em_andamento',
          data_inicio: startIso,
          odo_inicio: resolvedOdo,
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

      await markInitialDepartureStopDone(trip.id, trip.veiculo_id, startIso, resolvedOdo)
      await fetchTrips(trip.veiculo_id, true)
      return data
    } catch (err) {
      if (err instanceof Error && err.message.includes('Já existe outra viagem')) {
        throw err
      }
      trips.value = trips.value.map((t) => (t.id === trip.id ? optimistic : t))
      writeTripsCache(uid, trip.veiculo_id, trips.value)
      await enqueueTripLifecycle({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        mode: 'start',
        odoKm: resolvedOdo,
        timestampIso: startIso,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao iniciar viagem.',
      })
      await markInitialDepartureStopDone(trip.id, trip.veiculo_id, startIso, resolvedOdo)
      return optimistic
    }
  }

  async function finishTrip(trip: TripRecord, odoFim?: number | null): Promise<TripRecord> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const endIso = new Date().toISOString()
    const resolvedOdo = odoFim ?? trip.odo_fim ?? null
    const optimistic: TripRecord = {
      ...trip,
      status: 'concluida',
      data_fim: endIso,
      odo_fim: resolvedOdo,
    }

    if (!isOnline.value) {
      trips.value = trips.value.map((t) => (t.id === trip.id ? optimistic : t))
      writeTripsCache(uid, trip.veiculo_id, trips.value)
      await enqueueTripLifecycle({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        mode: 'finish',
        odoKm: resolvedOdo,
        timestampIso: endIso,
      })
      return optimistic
    }

    try {
      const { data, error: updateError } = await supabase
        .from('viagens')
        .update({
          status: 'concluida',
          data_fim: endIso,
          odo_fim: resolvedOdo,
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
    } catch (err) {
      trips.value = trips.value.map((t) => (t.id === trip.id ? optimistic : t))
      writeTripsCache(uid, trip.veiculo_id, trips.value)
      await enqueueTripLifecycle({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        mode: 'finish',
        odoKm: resolvedOdo,
        timestampIso: endIso,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao concluir viagem.',
      })
      return optimistic
    }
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

    await deleteCachedTripBundle(uid, trip.id)
    await fetchTrips(trip.veiculo_id, true)
  }

  async function addStop(params: {
    trip: TripRecord
    titulo: string
    tipo: TripStopType
    diaNumero?: number
    dataPrevista?: string | null
    horarioPrevisto?: string | null
    kmPrevisto?: number | null
    localBusca?: string | null
    observacoes?: string | null
    latitude?: number | null
    longitude?: number | null
    tipoVinculo?: TripStopBinding | null
    tempoParadaMin?: number | null
    janelaAbre?: string | null
    janelaFecha?: string | null
    compromissoAte?: string | null
    perfilTerreno?: TripTerrainProfile | null
    fusoIana?: string | null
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
      data_prevista: params.dataPrevista?.trim() || null,
      horario_previsto: params.horarioPrevisto?.trim() || null,
      titulo: params.titulo.trim(),
      tipo: params.tipo,
      km_previsto: params.kmPrevisto ?? null,
      local_busca: params.localBusca?.trim() || null,
      observacoes: params.observacoes?.trim() || null,
      ...(params.latitude !== undefined ? { latitude: params.latitude } : {}),
      ...(params.longitude !== undefined ? { longitude: params.longitude } : {}),
      ...(params.tipoVinculo !== undefined ? { tipo_vinculo: params.tipoVinculo } : {}),
      ...(params.tempoParadaMin !== undefined ? { tempo_parada_min: params.tempoParadaMin } : {}),
      ...(params.janelaAbre !== undefined ? { janela_abre: params.janelaAbre?.trim() || null } : {}),
      ...(params.janelaFecha !== undefined ? { janela_fecha: params.janelaFecha?.trim() || null } : {}),
      ...(params.compromissoAte !== undefined ? { compromisso_ate: params.compromissoAte?.trim() || null } : {}),
      ...(params.perfilTerreno !== undefined ? { perfil_terreno: params.perfilTerreno } : {}),
      ...(params.fusoIana !== undefined ? { fuso_iana: params.fusoIana?.trim() || null } : {}),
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
      dataPrevista?: string | null
      horarioPrevisto?: string | null
      kmPrevisto?: number | null
      localBusca?: string | null
      observacoes?: string | null
      latitude?: number | null
      longitude?: number | null
      tipoVinculo?: TripStopBinding | null
      tempoParadaMin?: number | null
      janelaAbre?: string | null
      janelaFecha?: string | null
      compromissoAte?: string | null
      perfilTerreno?: TripTerrainProfile | null
      fusoIana?: string | null
    },
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const updatePayload: Database['public']['Tables']['paradas_viagem']['Update'] = {
      titulo: updates.titulo.trim(),
      tipo: updates.tipo,
      dia_numero: updates.diaNumero >= 1 ? updates.diaNumero : 1,
      data_prevista: updates.dataPrevista?.trim() || null,
      horario_previsto: updates.horarioPrevisto?.trim() || null,
      km_previsto: updates.kmPrevisto ?? null,
      local_busca: updates.localBusca?.trim() || null,
      observacoes: updates.observacoes?.trim() || null,
    }
    if (updates.latitude !== undefined) {
      updatePayload.latitude = updates.latitude
    }
    if (updates.longitude !== undefined) {
      updatePayload.longitude = updates.longitude
    }
    if (updates.tipoVinculo !== undefined) {
      updatePayload.tipo_vinculo = updates.tipoVinculo
    }
    if (updates.tempoParadaMin !== undefined) {
      updatePayload.tempo_parada_min = updates.tempoParadaMin
    }
    if (updates.janelaAbre !== undefined) {
      updatePayload.janela_abre = updates.janelaAbre?.trim() || null
    }
    if (updates.janelaFecha !== undefined) {
      updatePayload.janela_fecha = updates.janelaFecha?.trim() || null
    }
    if (updates.compromissoAte !== undefined) {
      updatePayload.compromisso_ate = updates.compromissoAte?.trim() || null
    }
    if (updates.perfilTerreno !== undefined) {
      updatePayload.perfil_terreno = updates.perfilTerreno
    }
    if (updates.fusoIana !== undefined) {
      updatePayload.fuso_iana = updates.fusoIana?.trim() || null
    }

    const { error: updateError } = await supabase
      .from('paradas_viagem')
      .update(updatePayload)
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
      relato?: string | null
      capturadaEm?: Date | null
      exifGps?: { latitude: number; longitude: number } | null
      extraPhotos?: Array<{
        blob: Blob
        legenda?: string | null
        capturadaEm: Date
        gps: { latitude: number; longitude: number } | null
      }>
    },
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const isCheckingIn = !stop.checkin_em
    const nowIso = new Date().toISOString()

    if (!isCheckingIn) {
      // Preserva latitude/longitude planejadas da parada para manter GPS offline disponível!
      let { error: updateError } = await supabase
        .from('paradas_viagem')
        .update({
          checkin_em: null,
          checkin_odo_km: null,
          status_parada: 'pendente',
        })
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updateError && isMissingTripColumnError(updateError, 'status_parada')) {
        const retryRes = await supabase
          .from('paradas_viagem')
          .update({
            checkin_em: null,
            checkin_odo_km: null,
          })
          .eq('id', stop.id)
          .eq('user_id', uid)
        updateError = retryRes.error
      }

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
    const hasRelatoOption = options?.relato !== undefined
    const relatoVal = hasRelatoOption ? (options?.relato?.trim() || null) : (stop.relato ?? null)
    const capturadaIso = options?.capturadaEm ? options.capturadaEm.toISOString() : nowIso
    const resolvedLat = coords?.latitude ?? stop.latitude ?? null
    const resolvedLng = coords?.longitude ?? stop.longitude ?? null
    const extraPhotos = options?.extraPhotos ?? []

    if (hasRelatoOption) {
      const fb = readTripStoryFallback(uid)
      if (relatoVal) {
        fb.relatosByStop[stop.id] = relatoVal
      } else {
        delete fb.relatosByStop[stop.id]
      }
      writeTripStoryFallback(uid, fb)
    }

    const applyOptimisticStop = () => {
      stopsByTrip.value = {
        ...stopsByTrip.value,
        [stop.viagem_id]: (stopsByTrip.value[stop.viagem_id] ?? []).map((s) =>
          s.id === stop.id
            ? {
                ...s,
                checkin_em: nowIso,
                checkin_odo_km: odoVal,
                status_parada: 'concluida',
                latitude: resolvedLat,
                longitude: resolvedLng,
                ...(hasRelatoOption ? { relato: relatoVal } : {}),
              }
            : s,
        ),
      }
    }

    const enqueueExtraPhotos = async () => {
      if (extraPhotos.length === 0) {
        return
      }
      const matchedTrip = trips.value.find((t) => t.id === stop.viagem_id)
      if (!matchedTrip) {
        return
      }
      await addTripPhotos({
        trip: matchedTrip,
        paradaId: stop.id,
        photos: extraPhotos,
      })
    }

    if (!isOnline.value) {
      await enqueueStopCheckin({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        checkinEm: nowIso,
        checkinOdoKm: odoVal,
        latitude: resolvedLat,
        longitude: resolvedLng,
        photoBlob,
        legenda: photoBlob ? legenda : null,
        relato: hasRelatoOption ? relatoVal : undefined,
        capturadaEm: photoBlob ? capturadaIso : null,
      })
      applyOptimisticStop()
      await persistTripBundle(stop.viagem_id, stop.veiculo_id)
      await enqueueExtraPhotos()
      return { queuedOffline: true }
    }

    try {
      const updatePayload: Database['public']['Tables']['paradas_viagem']['Update'] = {
        checkin_em: nowIso,
        checkin_odo_km: odoVal,
        status_parada: 'concluida',
      }
      if (resolvedLat !== null && resolvedLng !== null) {
        updatePayload.latitude = resolvedLat
        updatePayload.longitude = resolvedLng
      }
      if (hasRelatoOption) {
        updatePayload.relato = relatoVal
      }
      let { error: updateError } = await supabase
        .from('paradas_viagem')
        .update(updatePayload)
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updateError && hasRelatoOption && isMissingTripColumnError(updateError, 'relato')) {
        delete updatePayload.relato
        const retryRes = await supabase
          .from('paradas_viagem')
          .update(updatePayload)
          .eq('id', stop.id)
          .eq('user_id', uid)
        updateError = retryRes.error
      }

      if (updateError && isMissingTripColumnError(updateError, 'status_parada')) {
        delete updatePayload.status_parada
        const retryRes = await supabase
          .from('paradas_viagem')
          .update(updatePayload)
          .eq('id', stop.id)
          .eq('user_id', uid)
        updateError = retryRes.error
      }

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
          latitude: resolvedLat,
          longitude: resolvedLng,
        })
        if (photoErr) {
          throw photoErr
        }
      }

      await enqueueExtraPhotos()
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
        latitude: resolvedLat,
        longitude: resolvedLng,
        photoBlob,
        legenda: photoBlob ? legenda : null,
        relato: hasRelatoOption ? relatoVal : undefined,
        capturadaEm: photoBlob ? capturadaIso : null,
        lastError: message,
      })
      applyOptimisticStop()
      await persistTripBundle(stop.viagem_id, stop.veiculo_id)
      await enqueueExtraPhotos()
      return { queuedOffline: true }
    }
  }

  async function saveStopRelato(
    stop: TripStopRecord,
    relato: string | null,
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const cleaned = relato?.trim() || null

    const fb = readTripStoryFallback(uid)
    if (cleaned) {
      fb.relatosByStop[stop.id] = cleaned
    } else {
      delete fb.relatosByStop[stop.id]
    }
    writeTripStoryFallback(uid, fb)

    stopsByTrip.value = {
      ...stopsByTrip.value,
      [stop.viagem_id]: (stopsByTrip.value[stop.viagem_id] ?? []).map((s) =>
        s.id === stop.id ? { ...s, relato: cleaned } : s,
      ),
    }
    await persistTripBundle(stop.viagem_id, stop.veiculo_id)

    if (!isOnline.value) {
      await enqueueStopRelato({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        relato: cleaned,
      })
      return { queuedOffline: true }
    }

    try {
      const { error: updateErr } = await supabase
        .from('paradas_viagem')
        .update({ relato: cleaned })
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updateErr && !isMissingTripColumnError(updateErr, 'relato')) {
        throw updateErr
      }
      return { queuedOffline: false }
    } catch (err) {
      await enqueueStopRelato({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        relato: cleaned,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao salvar relato.',
      })
      return { queuedOffline: true }
    }
  }

  async function setStopStatus(
    stop: TripStopRecord,
    status: TripStopStatus,
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const clearCheckin = status === 'pendente' || status === 'pulada' || status === 'substituida'
    stopsByTrip.value = {
      ...stopsByTrip.value,
      [stop.viagem_id]: (stopsByTrip.value[stop.viagem_id] ?? []).map((s) =>
        s.id === stop.id
          ? {
              ...s,
              status_parada: status,
              ...(clearCheckin ? { checkin_em: null, checkin_odo_km: null } : {}),
            }
          : s,
      ),
    }
    await persistTripBundle(stop.viagem_id, stop.veiculo_id)

    if (!isOnline.value) {
      await enqueueStopStatus({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        statusParada: status,
        clearCheckin,
      })
      return { queuedOffline: true }
    }

    try {
      const payload: Database['public']['Tables']['paradas_viagem']['Update'] = {
        status_parada: status,
      }
      if (clearCheckin) {
        payload.checkin_em = null
        payload.checkin_odo_km = null
      }
      const { error: statusErr } = await supabase
        .from('paradas_viagem')
        .update(payload)
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (statusErr && !isMissingTripColumnError(statusErr, 'status_parada')) {
        throw statusErr
      }
      return { queuedOffline: false }
    } catch (err) {
      await enqueueStopStatus({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        statusParada: status,
        clearCheckin,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao atualizar status.',
      })
      return { queuedOffline: true }
    }
  }

  async function toggleTripRainMode(
    trip: TripRecord,
    nextRainMode: boolean,
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    trips.value = trips.value.map((t) =>
      t.id === trip.id ? { ...t, modo_chuva: nextRainMode } : t,
    )
    if (loadedVehicleId.value === trip.veiculo_id) {
      writeTripsCache(uid, trip.veiculo_id, trips.value)
    }

    if (!isOnline.value) {
      await enqueueTripSettings({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        modoChuva: nextRainMode,
      })
      return { queuedOffline: true }
    }

    try {
      const { error: updErr } = await supabase
        .from('viagens')
        .update({ modo_chuva: nextRainMode })
        .eq('id', trip.id)
        .eq('user_id', uid)
      if (updErr && !isMissingTripColumnError(updErr, 'modo_chuva')) {
        throw updErr
      }
      return { queuedOffline: false }
    } catch (err) {
      await enqueueTripSettings({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        modoChuva: nextRainMode,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao atualizar Modo Chuva.',
      })
      return { queuedOffline: true }
    }
  }

  async function applyContingencySkipPlan(
    trip: TripRecord,
    params: { skipIds: string[]; restoreIds: string[]; rainMode?: boolean },
  ): Promise<{ queuedOffline: boolean }> {
    const allStops = stopsByTrip.value[trip.id] ?? []
    let queuedAny = false

    for (const stopId of params.skipIds) {
      const target = allStops.find((s) => s.id === stopId)
      if (target) {
        const res = await setStopStatus(target, 'pulada')
        if (res.queuedOffline) queuedAny = true
      }
    }
    for (const stopId of params.restoreIds) {
      const target = allStops.find((s) => s.id === stopId)
      if (target) {
        const res = await setStopStatus(target, 'pendente')
        if (res.queuedOffline) queuedAny = true
      }
    }
    if (params.rainMode !== undefined && Boolean(trip.modo_chuva) !== params.rainMode) {
      const res = await toggleTripRainMode(trip, params.rainMode)
      if (res.queuedOffline) queuedAny = true
    }

    return { queuedOffline: queuedAny }
  }

  async function saveTripStory(
    trip: TripRecord,
    historiaGerada: string | null,
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const cleaned = historiaGerada?.trim() || null

    const fb = readTripStoryFallback(uid)
    if (cleaned) {
      fb.storiesByTrip[trip.id] = cleaned
    } else {
      delete fb.storiesByTrip[trip.id]
    }
    writeTripStoryFallback(uid, fb)

    trips.value = trips.value.map((t) =>
      t.id === trip.id ? { ...t, historia_gerada: cleaned } : t,
    )
    if (loadedVehicleId.value === trip.veiculo_id) {
      writeTripsCache(uid, trip.veiculo_id, trips.value)
    }

    if (!isOnline.value) {
      return
    }

    const { error: updateErr } = await supabase
      .from('viagens')
      .update({ historia_gerada: cleaned })
      .eq('id', trip.id)
      .eq('user_id', uid)

    if (updateErr && !isMissingTripColumnError(updateErr, 'historia_gerada')) {
      throw updateErr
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
  }): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const expenseId = crypto.randomUUID()
    const dataHora = new Date().toISOString()
    const valorNum = Number(params.valor.toFixed(2))
    const desc = params.descricao.trim()
    const obs = params.observacoes?.trim() || null

    const optimistic: TripExpenseRecord = {
      id: expenseId,
      user_id: uid,
      veiculo_id: params.trip.veiculo_id,
      viagem_id: params.trip.id,
      parada_id: null,
      categoria: params.categoria,
      descricao: desc,
      valor: valorNum,
      data_hora: dataHora,
      observacoes: obs,
      created_at: dataHora,
      updated_at: dataHora,
    }

    expensesByTrip.value = {
      ...expensesByTrip.value,
      [params.trip.id]: [optimistic, ...(expensesByTrip.value[params.trip.id] ?? [])],
    }
    await persistTripBundle(params.trip.id, params.trip.veiculo_id)

    if (!isOnline.value) {
      await enqueueTripExpense({
        veiculoId: params.trip.veiculo_id,
        viagemId: params.trip.id,
        expenseId,
        categoria: params.categoria,
        descricao: desc,
        valor: valorNum,
        dataHora,
        observacoes: obs,
      })
      return { queuedOffline: true }
    }

    try {
      const { error: insertErr } = await supabase.from('gastos_viagem').insert({
        id: expenseId,
        user_id: uid,
        veiculo_id: params.trip.veiculo_id,
        viagem_id: params.trip.id,
        categoria: params.categoria,
        descricao: desc,
        valor: valorNum,
        data_hora: dataHora,
        observacoes: obs,
      })

      if (insertErr) {
        throw insertErr
      }

      await fetchTripDetails(params.trip.id, { skipGeocode: true })
      return { queuedOffline: false }
    } catch (err) {
      await enqueueTripExpense({
        veiculoId: params.trip.veiculo_id,
        viagemId: params.trip.id,
        expenseId,
        categoria: params.categoria,
        descricao: desc,
        valor: valorNum,
        dataHora,
        observacoes: obs,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao salvar gasto.',
      })
      return { queuedOffline: true }
    }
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

  async function toggleChecklistItem(item: TripChecklistRecord): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const nextValue = !item.concluido
    checklistsByTrip.value = {
      ...checklistsByTrip.value,
      [item.viagem_id]: (checklistsByTrip.value[item.viagem_id] ?? []).map((entry) =>
        entry.id === item.id ? { ...entry, concluido: nextValue } : entry,
      ),
    }
    await persistTripBundle(item.viagem_id, item.veiculo_id)

    if (!isOnline.value) {
      await enqueueChecklistToggle({
        veiculoId: item.veiculo_id,
        viagemId: item.viagem_id,
        itemId: item.id,
        concluido: nextValue,
      })
      return { queuedOffline: true }
    }

    try {
      const { error: updateError } = await supabase
        .from('checklists')
        .update({ concluido: nextValue })
        .eq('id', item.id)
        .eq('user_id', uid)

      if (updateError) {
        throw updateError
      }

      await fetchTripDetails(item.viagem_id, { silent: true, skipGeocode: true })
      return { queuedOffline: false }
    } catch (err) {
      await enqueueChecklistToggle({
        veiculoId: item.veiculo_id,
        viagemId: item.viagem_id,
        itemId: item.id,
        concluido: nextValue,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao atualizar checklist.',
      })
      return { queuedOffline: true }
    }
  }

  async function applyGoogleMapsUrlToStops(
    tripId: string,
    mapsUrl: string,
    dayNumber?: number | null,
  ): Promise<{ updatedCount: number; totalWaypoints: number }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const waypoints = parseGoogleMapsDirectionsUrl(mapsUrl).filter(
      (wp) => wp.latitude !== null && wp.longitude !== null,
    )
    if (waypoints.length === 0) {
      return { updatedCount: 0, totalWaypoints: 0 }
    }

    const allStops = stopsByTrip.value[tripId] ?? []
    const candidates = dayNumber
      ? allStops.filter((s) => s.dia_numero === dayNumber)
      : allStops

    if (candidates.length === 0) {
      return { updatedCount: 0, totalWaypoints: waypoints.length }
    }

    const matchedUpdates: Array<{ stop: TripStopRecord; latitude: number; longitude: number }> = []
    const usedStopIds = new Set<string>()

    for (const wp of waypoints) {
      const wpNorm = normalizeLabelForMatch(wp.label)
      if (!wpNorm) {
        continue
      }
      const wpTokens = wpNorm.split(' ').filter((t) => t.length >= 4)

      let bestStop: TripStopRecord | null = null
      let bestScore = 0

      for (const stop of candidates) {
        if (usedStopIds.has(stop.id)) {
          continue
        }
        const stopNorm = normalizeLabelForMatch([stop.titulo, stop.local_busca].filter(Boolean).join(' '))
        let score = 0
        if (stopNorm.includes(wpNorm) || wpNorm.includes(stopNorm)) {
          score += 10
        }
        for (const token of wpTokens) {
          if (stopNorm.includes(token)) {
            score += 2
          }
        }
        if (score > bestScore) {
          bestScore = score
          bestStop = stop
        }
      }

      if (bestStop && bestScore >= 2 && wp.latitude !== null && wp.longitude !== null) {
        usedStopIds.add(bestStop.id)
        matchedUpdates.push({
          stop: bestStop,
          latitude: wp.latitude,
          longitude: wp.longitude,
        })
      }
    }

    if (matchedUpdates.length === 0 && candidates.length === waypoints.length) {
      for (let i = 0; i < candidates.length; i++) {
        const stop = candidates[i]!
        const wp = waypoints[i]!
        if (wp.latitude !== null && wp.longitude !== null) {
          matchedUpdates.push({ stop, latitude: wp.latitude, longitude: wp.longitude })
        }
      }
    }

    if (matchedUpdates.length === 0) {
      return { updatedCount: 0, totalWaypoints: waypoints.length }
    }

    if (isOnline.value) {
      await Promise.allSettled(
        matchedUpdates.map((u) =>
          supabase
            .from('paradas_viagem')
            .update({ latitude: u.latitude, longitude: u.longitude })
            .eq('id', u.stop.id)
            .eq('user_id', uid),
        ),
      )
    }

    const byId = new Map(matchedUpdates.map((u) => [u.stop.id, u]))
    stopsByTrip.value = {
      ...stopsByTrip.value,
      [tripId]: allStops.map((s) => {
        const hit = byId.get(s.id)
        return hit ? { ...s, latitude: hit.latitude, longitude: hit.longitude } : s
      }),
    }

    await persistTripBundle(tripId, candidates[0]?.veiculo_id)
    return { updatedCount: matchedUpdates.length, totalWaypoints: waypoints.length }
  }

  async function saveTripRouteReport(
    tripId: string,
    veiculoId: string,
    key: string,
    report: TripRouteConditionsReport,
  ): Promise<void> {
    const existing = routeReportsByTrip.value[tripId] ?? {}
    routeReportsByTrip.value = {
      ...routeReportsByTrip.value,
      [tripId]: {
        ...existing,
        [key]: report,
      },
    }
    await persistTripBundle(tripId, veiculoId)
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

  async function completeFuelStopCheckin(
    stop: TripStopRecord,
    params: {
      fuelEntryId: string
      odoKm: number | null
      timestampIso: string
      coords: { latitude: number; longitude: number } | null
    },
  ): Promise<{ queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    // Preserva sempre o pino verificado da parada se já existir
    const hasStopCoords = stop.latitude != null && stop.longitude != null
    const resolvedLat = hasStopCoords ? stop.latitude : (params.coords?.latitude ?? null)
    const resolvedLng = hasStopCoords ? stop.longitude : (params.coords?.longitude ?? null)

    stopsByTrip.value = {
      ...stopsByTrip.value,
      [stop.viagem_id]: (stopsByTrip.value[stop.viagem_id] ?? []).map((s) =>
        s.id === stop.id
          ? {
              ...s,
              status_parada: 'concluida',
              checkin_em: params.timestampIso,
              checkin_odo_km: params.odoKm,
              latitude: resolvedLat,
              longitude: resolvedLng,
            }
          : s,
      ),
    }
    await persistTripBundle(stop.viagem_id, stop.veiculo_id)
    await linkFuelEntryToStop(params.fuelEntryId, stop.id)

    if (!isOnline.value) {
      await enqueueStopCheckin({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        checkinEm: params.timestampIso,
        checkinOdoKm: params.odoKm,
        latitude: resolvedLat,
        longitude: resolvedLng,
        photoBlob: null,
        legenda: null,
        capturadaEm: null,
      })
      return { queuedOffline: true }
    }

    try {
      const updatePayload: Database['public']['Tables']['paradas_viagem']['Update'] = {
        status_parada: 'concluida',
        checkin_em: params.timestampIso,
        checkin_odo_km: params.odoKm,
      }
      if (!hasStopCoords && resolvedLat !== null && resolvedLng !== null) {
        updatePayload.latitude = resolvedLat
        updatePayload.longitude = resolvedLng
      }
      let { error: updErr } = await supabase
        .from('paradas_viagem')
        .update(updatePayload)
        .eq('id', stop.id)
        .eq('user_id', uid)

      if (updErr && isMissingTripColumnError(updErr, 'status_parada')) {
        delete updatePayload.status_parada
        const retryRes = await supabase
          .from('paradas_viagem')
          .update(updatePayload)
          .eq('id', stop.id)
          .eq('user_id', uid)
        updErr = retryRes.error
      }

      if (updErr) {
        throw updErr
      }
      return { queuedOffline: false }
    } catch (err) {
      await enqueueStopCheckin({
        veiculoId: stop.veiculo_id,
        viagemId: stop.viagem_id,
        stopId: stop.id,
        checkinEm: params.timestampIso,
        checkinOdoKm: params.odoKm,
        latitude: resolvedLat,
        longitude: resolvedLng,
        photoBlob: null,
        legenda: null,
        capturadaEm: null,
        lastError: err instanceof Error ? err.message : 'Falha de conexão no check-in do posto.',
      })
      return { queuedOffline: true }
    }
  }

  async function insertImprovisedFuelStop(
    trip: TripRecord,
    params: {
      fuelEntryId: string
      replacedStop?: TripStopRecord | null
      postoNome: string | null
      odoKm: number | null
      kmPrevisto: number | null
      dayNumber: number
      afterStopId?: string | null
      timestampIso: string
      coords: { latitude: number; longitude: number } | null
      tanqueCheio: boolean
      litros: number | null
    },
  ): Promise<{ stop: TripStopRecord; queuedOffline: boolean }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    let queuedAny = false
    if (params.replacedStop) {
      const repRes = await setStopStatus(params.replacedStop, 'substituida')
      if (repRes.queuedOffline) {
        queuedAny = true
      }
    }

    const currentStops = stopsByTrip.value[trip.id] ?? []
    const dayStops = currentStops.filter((s) => (s.dia_numero || 1) === params.dayNumber)
    let targetOrder = dayStops.reduce((max, s) => Math.max(max, s.ordem), 0) + 1
    if (params.replacedStop && (params.replacedStop.dia_numero || 1) === params.dayNumber) {
      targetOrder = params.replacedStop.ordem
    } else if (params.afterStopId) {
      const afterStop = dayStops.find((s) => s.id === params.afterStopId)
      if (afterStop) {
        targetOrder = afterStop.ordem
      }
    }

    const litersLabel =
      params.litros !== null && Number.isFinite(params.litros)
        ? `${params.litros.toFixed(2).replace('.', ',')} L`
        : null
    const fillDesc = params.tanqueCheio
      ? litersLabel
        ? `Tanque cheio (${litersLabel})`
        : 'Tanque cheio'
      : litersLabel
        ? `Abastecimento parcial (${litersLabel})`
        : 'Abastecimento parcial'
    const obsParts = [fillDesc]
    if (params.replacedStop) {
      obsParts.push(`Substituiu "${params.replacedStop.titulo}"`)
    }

    const nowIso = new Date().toISOString()
    const newId = crypto.randomUUID()
    const resolvedTitle = params.postoNome?.trim()
      ? `Abastecimento - ${params.postoNome.trim()}`
      : 'Abastecimento improvisado'
    const dataPrevista = params.replacedStop?.data_prevista ?? params.timestampIso.slice(0, 10)
    const fusoIana =
      params.replacedStop?.fuso_iana ??
      inferBrazilTimezoneIana(
        params.replacedStop?.local_busca ?? trip.origem,
        params.coords?.longitude,
      )

    const queueStopPayload = {
      id: newId,
      ordem: targetOrder,
      dia_numero: params.dayNumber >= 1 ? params.dayNumber : 1,
      data_prevista: dataPrevista,
      horario_previsto: null,
      titulo: resolvedTitle,
      tipo: 'abastecimento' as TripStopType,
      km_previsto: params.kmPrevisto,
      local_busca: params.postoNome?.trim() || null,
      checkin_em: params.timestampIso,
      checkin_odo_km: params.odoKm,
      latitude: params.coords?.latitude ?? null,
      longitude: params.coords?.longitude ?? null,
      observacoes: obsParts.join(' · '),
      tipo_vinculo: 'autonomia' as TripStopBinding,
      status_parada: 'concluida' as TripStopStatus,
      improvisada: true,
      tempo_parada_min: 15,
      fuso_iana: fusoIana,
    }

    const optimisticStop: TripStopRecord = {
      ...queueStopPayload,
      user_id: uid,
      veiculo_id: trip.veiculo_id,
      viagem_id: trip.id,
      relato: null,
      janela_abre: null,
      janela_fecha: null,
      compromisso_ate: null,
      perfil_terreno: null,
      created_at: nowIso,
      updated_at: nowIso,
    }

    stopsByTrip.value = {
      ...stopsByTrip.value,
      [trip.id]: [...currentStops, optimisticStop],
    }
    await persistTripBundle(trip.id, trip.veiculo_id)
    await linkFuelEntryToStop(params.fuelEntryId, newId)

    if (!isOnline.value) {
      await enqueueStopInsert({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        stop: queueStopPayload,
      })
      return { stop: optimisticStop, queuedOffline: true }
    }

    try {
      const fullInsert: Database['public']['Tables']['paradas_viagem']['Insert'] = {
        ...queueStopPayload,
        user_id: uid,
        veiculo_id: trip.veiculo_id,
        viagem_id: trip.id,
      }
      let { error: insErr } = await supabase
        .from('paradas_viagem')
        .upsert(fullInsert, { onConflict: 'id' })

      if (
        insErr &&
        (isMissingTripColumnError(insErr, 'tipo_vinculo') ||
          isMissingTripColumnError(insErr, 'status_parada') ||
          isMissingTripColumnError(insErr, 'improvisada') ||
          isMissingTripColumnError(insErr, 'tempo_parada_min') ||
          isMissingTripColumnError(insErr, 'fuso_iana'))
      ) {
        const {
          tipo_vinculo: _v,
          status_parada: _st,
          improvisada: _imp,
          tempo_parada_min: _tm,
          fuso_iana: _tz,
          ...fallbackInsert
        } = fullInsert
        const retryRes = await supabase
          .from('paradas_viagem')
          .upsert(fallbackInsert, { onConflict: 'id' })
        insErr = retryRes.error
      }

      if (insErr) {
        throw insErr
      }
      return { stop: optimisticStop, queuedOffline: queuedAny }
    } catch (err) {
      await enqueueStopInsert({
        veiculoId: trip.veiculo_id,
        viagemId: trip.id,
        stop: queueStopPayload,
        lastError: err instanceof Error ? err.message : 'Falha de conexão ao salvar parada improvisada.',
      })
      return { stop: optimisticStop, queuedOffline: true }
    }
  }

  return {
    trips: readonly(trips),
    activeTrip,
    stopsByTrip: readonly(stopsByTrip),
    checklistsByTrip: readonly(checklistsByTrip),
    photosByTrip: readonly(photosByTrip),
    expensesByTrip: readonly(expensesByTrip),
    routeReportsByTrip: readonly(routeReportsByTrip),
    offlineReadyByTrip: readonly(offlineReadyByTrip),
    signedPhotoUrls: readonly(signedPhotoUrls),
    loading: readonly(loading),
    loadingDetails: readonly(loadingDetails),
    error: readonly(error),
    hydrateTripsFromCache,
    fetchTrips,
    fetchTripDetails,
    createTrip,
    updateTrip,
    startTrip,
    finishTrip,
    deleteTrip,
    addStop,
    updateStop,
    reorderStopInDay,
    toggleStopCheckin,
    completeFuelStopCheckin,
    insertImprovisedFuelStop,
    setStopStatus,
    toggleTripRainMode,
    applyContingencySkipPlan,
    saveStopRelato,
    saveTripStory,
    deleteStop,
    addTripPhotos,
    deleteTripPhoto,
    addTripExpense,
    deleteTripExpense,
    addChecklistItem,
    applyDefaultChecklistPreset,
    toggleChecklistItem,
    deleteChecklistItem,
    applyGoogleMapsUrlToStops,
    saveTripRouteReport,
  }
}
