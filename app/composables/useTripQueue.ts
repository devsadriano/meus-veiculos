import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Database } from '~/types/database.types'
import type {
  TripChecklistRecord,
  TripExpenseCategory,
  TripExpenseRecord,
  TripPhotoRecord,
  TripStopRecord,
} from '~/utils/tripHelpers'
import type { TripRouteConditionsReport } from '~/utils/tripRouteConditions'

export interface CachedTripBundle {
  cacheKey: string
  userId: string
  tripId: string
  veiculoId: string
  stops: TripStopRecord[]
  checklists: TripChecklistRecord[]
  photos: TripPhotoRecord[]
  expenses: TripExpenseRecord[]
  routeReports: Record<string, TripRouteConditionsReport>
  updatedAt: string
}

export type PendingTripAction =
  | {
      id: string
      actionType: 'stop_checkin'
      userId: string
      veiculoId: string
      viagemId: string
      stopId: string
      checkinEm: string
      checkinOdoKm: number | null
      latitude: number | null
      longitude: number | null
      photoBlob: Blob | null
      legenda: string | null
      relato?: string | null
      capturadaEm: string | null
      createdAtLocal: string
      lastError: string | null
    }
  | {
      id: string
      actionType: 'stop_relato'
      userId: string
      veiculoId: string
      viagemId: string
      stopId: string
      relato: string | null
      createdAtLocal: string
      lastError: string | null
    }
  | {
      id: string
      actionType: 'trip_photo'
      userId: string
      veiculoId: string
      viagemId: string
      paradaId: string | null
      photoBlob: Blob
      legenda: string | null
      capturadaEm: string
      latitude: number | null
      longitude: number | null
      createdAtLocal: string
      lastError: string | null
    }
  | {
      id: string
      actionType: 'checklist_toggle'
      userId: string
      veiculoId: string
      viagemId: string
      itemId: string
      concluido: boolean
      createdAtLocal: string
      lastError: string | null
    }
  | {
      id: string
      actionType: 'trip_expense'
      userId: string
      veiculoId: string
      viagemId: string
      expenseId: string
      categoria: TripExpenseCategory
      descricao: string
      valor: number
      dataHora: string
      observacoes: string | null
      createdAtLocal: string
      lastError: string | null
    }
  | {
      id: string
      actionType: 'trip_lifecycle'
      userId: string
      veiculoId: string
      viagemId: string
      mode: 'start' | 'finish'
      odoKm: number | null
      timestampIso: string
      createdAtLocal: string
      lastError: string | null
    }

interface TripQueueDB extends DBSchema {
  pending_trip_actions: {
    key: string
    value: PendingTripAction
  }
  trip_details_cache: {
    key: string
    value: CachedTripBundle
  }
}

const DB_NAME = 'meus-veiculos-trips-db'
const DB_VERSION = 2
const STORE_NAME = 'pending_trip_actions'
const CACHE_STORE_NAME = 'trip_details_cache'
const STORAGE_BUCKET = 'viagens-fotos'

let tripDbPromise: Promise<IDBPDatabase<TripQueueDB>> | null = null

function getTripQueueDb(): Promise<IDBPDatabase<TripQueueDB>> {
  if (!import.meta.client) {
    throw new Error('IndexedDB indisponível fora do navegador.')
  }
  if (!tripDbPromise) {
    tripDbPromise = openDB<TripQueueDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          db.createObjectStore(CACHE_STORE_NAME, { keyPath: 'cacheKey' })
        }
      },
    })
  }
  return tripDbPromise
}

function buildBundleCacheKey(userId: string, tripId: string): string {
  return `${userId}:${tripId}`
}

function isMissingColumnError(err: unknown, columnName: string): boolean {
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

export function useTripQueue() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { isOnline } = useNetworkStatus()

  const pendingActions = useState<PendingTripAction[]>('trip-queue:items', () => [])
  const syncing = useState<boolean>('trip-queue:syncing', () => false)
  const lastSyncError = useState<string | null>('trip-queue:last-error', () => null)

  const pendingTripCount = computed(() => pendingActions.value.length)

  async function readCachedTripBundle(uid: string, tripId: string): Promise<CachedTripBundle | null> {
    if (!import.meta.client || !uid || !tripId) {
      return null
    }
    try {
      const db = await getTripQueueDb()
      const bundle = await db.get(CACHE_STORE_NAME, buildBundleCacheKey(uid, tripId))
      return bundle ?? null
    } catch {
      return null
    }
  }

  async function writeCachedTripBundle(bundle: Omit<CachedTripBundle, 'cacheKey'>): Promise<void> {
    if (!import.meta.client || !bundle.userId || !bundle.tripId) {
      return
    }
    try {
      const db = await getTripQueueDb()
      const plain: CachedTripBundle = JSON.parse(
        JSON.stringify({
          ...bundle,
          cacheKey: buildBundleCacheKey(bundle.userId, bundle.tripId),
        }),
      ) as CachedTripBundle
      await db.put(CACHE_STORE_NAME, plain)
    } catch {
      // Ignora falha de quota/serialização sem interromper fluxo principal
    }
  }

  async function deleteCachedTripBundle(uid: string, tripId: string): Promise<void> {
    if (!import.meta.client || !uid || !tripId) {
      return
    }
    try {
      const db = await getTripQueueDb()
      await db.delete(CACHE_STORE_NAME, buildBundleCacheKey(uid, tripId))
    } catch {
      // Ignora erro ao remover cache
    }
  }

  async function refreshTripQueue(): Promise<PendingTripAction[]> {
    if (!import.meta.client) {
      return []
    }
    try {
      const db = await getTripQueueDb()
      const all = await db.getAll(STORE_NAME)
      const uid = userId.value
      const filtered = uid ? all.filter((item) => item.userId === uid) : []
      filtered.sort((a, b) => a.createdAtLocal.localeCompare(b.createdAtLocal))
      pendingActions.value = filtered
      return filtered
    } catch {
      return pendingActions.value
    }
  }

  async function uploadTripPhoto(
    uid: string,
    tripId: string,
    photoId: string,
    blob: Blob,
  ): Promise<string> {
    const path = `${uid}/${tripId}/${photoId}.jpg`
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    })
    if (error) {
      throw error
    }
    return path
  }

  async function enqueueStopCheckin(params: {
    veiculoId: string
    viagemId: string
    stopId: string
    checkinEm: string
    checkinOdoKm: number | null
    latitude: number | null
    longitude: number | null
    photoBlob: Blob | null
    legenda: string | null
    relato?: string | null
    capturadaEm: string | null
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'stop_checkin',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      stopId: params.stopId,
      checkinEm: params.checkinEm,
      checkinOdoKm: params.checkinOdoKm,
      latitude: params.latitude,
      longitude: params.longitude,
      photoBlob: params.photoBlob,
      legenda: params.legenda,
      relato: params.relato ?? null,
      capturadaEm: params.capturadaEm,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  async function enqueueStopRelato(params: {
    veiculoId: string
    viagemId: string
    stopId: string
    relato: string | null
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'stop_relato',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      stopId: params.stopId,
      relato: params.relato,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  async function enqueueTripPhoto(params: {
    veiculoId: string
    viagemId: string
    paradaId: string | null
    photoBlob: Blob
    legenda: string | null
    capturadaEm: string
    latitude: number | null
    longitude: number | null
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'trip_photo',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      paradaId: params.paradaId,
      photoBlob: params.photoBlob,
      legenda: params.legenda,
      capturadaEm: params.capturadaEm,
      latitude: params.latitude,
      longitude: params.longitude,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  async function enqueueChecklistToggle(params: {
    veiculoId: string
    viagemId: string
    itemId: string
    concluido: boolean
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'checklist_toggle',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      itemId: params.itemId,
      concluido: params.concluido,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  async function enqueueTripExpense(params: {
    veiculoId: string
    viagemId: string
    expenseId: string
    categoria: TripExpenseCategory
    descricao: string
    valor: number
    dataHora: string
    observacoes: string | null
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'trip_expense',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      expenseId: params.expenseId,
      categoria: params.categoria,
      descricao: params.descricao,
      valor: params.valor,
      dataHora: params.dataHora,
      observacoes: params.observacoes,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  async function enqueueTripLifecycle(params: {
    veiculoId: string
    viagemId: string
    mode: 'start' | 'finish'
    odoKm: number | null
    timestampIso: string
    lastError?: string | null
  }): Promise<PendingTripAction> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }
    const item: PendingTripAction = {
      id: crypto.randomUUID(),
      actionType: 'trip_lifecycle',
      userId: uid,
      veiculoId: params.veiculoId,
      viagemId: params.viagemId,
      mode: params.mode,
      odoKm: params.odoKm,
      timestampIso: params.timestampIso,
      createdAtLocal: new Date().toISOString(),
      lastError: params.lastError ?? null,
    }
    const db = await getTripQueueDb()
    await db.put(STORE_NAME, item)
    await refreshTripQueue()
    return item
  }

  function hasPendingCheckin(stopId: string): boolean {
    return pendingActions.value.some(
      (item) => item.actionType === 'stop_checkin' && item.stopId === stopId,
    )
  }

  type PendingPhotoAction = Extract<
    PendingTripAction,
    { actionType: 'stop_checkin' | 'trip_photo' }
  >

  function getPendingPhotosForTrip(tripId: string): PendingPhotoAction[] {
    return pendingActions.value.filter(
      (item): item is PendingPhotoAction =>
        item.viagemId === tripId &&
        (item.actionType === 'trip_photo' ||
          (item.actionType === 'stop_checkin' && Boolean(item.photoBlob))),
    )
  }

  async function syncPendingTripActions(): Promise<{ synced: number; failed: number }> {
    const uid = userId.value
    if (!import.meta.client || !isOnline.value || syncing.value || !uid) {
      return { synced: 0, failed: 0 }
    }

    syncing.value = true
    lastSyncError.value = null
    let synced = 0
    let failed = 0

    try {
      const items = await refreshTripQueue()
      const db = await getTripQueueDb()

      for (const item of items) {
        if (item.userId !== uid) {
          continue
        }
        try {
          if (item.actionType === 'stop_checkin') {
            const updatePayload: Database['public']['Tables']['paradas_viagem']['Update'] = {
              checkin_em: item.checkinEm,
              checkin_odo_km: item.checkinOdoKm,
            }
            if (item.latitude !== null && item.longitude !== null) {
              updatePayload.latitude = item.latitude
              updatePayload.longitude = item.longitude
            }
            if (item.relato !== undefined && item.relato !== null) {
              updatePayload.relato = item.relato
            }
            let { error: stopErr } = await supabase
              .from('paradas_viagem')
              .update(updatePayload)
              .eq('id', item.stopId)
              .eq('user_id', uid)

            if (stopErr && 'relato' in updatePayload && isMissingColumnError(stopErr, 'relato')) {
              const { relato: _omit, ...fallbackPayload } = updatePayload
              const retryRes = await supabase
                .from('paradas_viagem')
                .update(fallbackPayload)
                .eq('id', item.stopId)
                .eq('user_id', uid)
              stopErr = retryRes.error
            }

            if (stopErr) {
              throw stopErr
            }

            if (item.photoBlob) {
              const photoId = item.id
              const fotoUrl = await uploadTripPhoto(uid, item.viagemId, photoId, item.photoBlob)
              const { error: photoErr } = await supabase.from('fotos_viagem').upsert(
                {
                  id: photoId,
                  user_id: uid,
                  veiculo_id: item.veiculoId,
                  viagem_id: item.viagemId,
                  parada_id: item.stopId,
                  foto_url: fotoUrl,
                  legenda: item.legenda,
                  capturada_em: item.capturadaEm ?? item.checkinEm,
                  latitude: item.latitude,
                  longitude: item.longitude,
                },
                { onConflict: 'id' },
              )
              if (photoErr) {
                throw photoErr
              }
            }
          } else if (item.actionType === 'stop_relato') {
            const { error: relatoErr } = await supabase
              .from('paradas_viagem')
              .update({ relato: item.relato })
              .eq('id', item.stopId)
              .eq('user_id', uid)

            if (relatoErr && !isMissingColumnError(relatoErr, 'relato')) {
              throw relatoErr
            }
          } else if (item.actionType === 'trip_photo') {
            const photoId = item.id
            const fotoUrl = await uploadTripPhoto(uid, item.viagemId, photoId, item.photoBlob)
            const { error: photoErr } = await supabase.from('fotos_viagem').upsert(
              {
                id: photoId,
                user_id: uid,
                veiculo_id: item.veiculoId,
                viagem_id: item.viagemId,
                parada_id: item.paradaId,
                foto_url: fotoUrl,
                legenda: item.legenda,
                capturada_em: item.capturadaEm,
                latitude: item.latitude,
                longitude: item.longitude,
              },
              { onConflict: 'id' },
            )
            if (photoErr) {
              throw photoErr
            }
          } else if (item.actionType === 'checklist_toggle') {
            const { error: checkErr } = await supabase
              .from('checklists')
              .update({ concluido: item.concluido })
              .eq('id', item.itemId)
              .eq('user_id', uid)
            if (checkErr) {
              throw checkErr
            }
          } else if (item.actionType === 'trip_expense') {
            const { error: expErr } = await supabase.from('gastos_viagem').upsert(
              {
                id: item.expenseId,
                user_id: uid,
                veiculo_id: item.veiculoId,
                viagem_id: item.viagemId,
                categoria: item.categoria,
                descricao: item.descricao,
                valor: item.valor,
                data_hora: item.dataHora,
                observacoes: item.observacoes,
              },
              { onConflict: 'id' },
            )
            if (expErr) {
              throw expErr
            }
          } else if (item.actionType === 'trip_lifecycle') {
            const updatePayload: Database['public']['Tables']['viagens']['Update'] =
              item.mode === 'start'
                ? {
                    status: 'em_andamento',
                    data_inicio: item.timestampIso,
                    ...(item.odoKm !== null ? { odo_inicio: item.odoKm } : {}),
                  }
                : {
                    status: 'concluida',
                    data_fim: item.timestampIso,
                    ...(item.odoKm !== null ? { odo_fim: item.odoKm } : {}),
                  }

            const { error: lifeErr } = await supabase
              .from('viagens')
              .update(updatePayload)
              .eq('id', item.viagemId)
              .eq('user_id', uid)
            if (lifeErr) {
              throw lifeErr
            }
          }

          await db.delete(STORE_NAME, item.id)
          synced += 1
        } catch (err) {
          failed += 1
          const message = err instanceof Error ? err.message : 'Erro ao sincronizar ação de viagem.'
          lastSyncError.value = message
          await db.put(STORE_NAME, { ...item, lastError: message })
        }
      }

      await refreshTripQueue()
      return { synced, failed }
    } finally {
      syncing.value = false
    }
  }

  return {
    pendingActions: readonly(pendingActions),
    pendingTripCount,
    syncing: readonly(syncing),
    lastSyncError: readonly(lastSyncError),
    readCachedTripBundle,
    writeCachedTripBundle,
    deleteCachedTripBundle,
    refreshTripQueue,
    uploadTripPhoto,
    enqueueStopCheckin,
    enqueueStopRelato,
    enqueueTripPhoto,
    enqueueChecklistToggle,
    enqueueTripExpense,
    enqueueTripLifecycle,
    hasPendingCheckin,
    getPendingPhotosForTrip,
    syncPendingTripActions,
  }
}
