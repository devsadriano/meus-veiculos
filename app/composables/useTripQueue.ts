import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Database } from '~/types/database.types'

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
      capturadaEm: string | null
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

interface TripQueueDB extends DBSchema {
  pending_trip_actions: {
    key: string
    value: PendingTripAction
  }
}

const DB_NAME = 'meus-veiculos-trips-db'
const DB_VERSION = 1
const STORE_NAME = 'pending_trip_actions'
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
      },
    })
  }
  return tripDbPromise
}

export function useTripQueue() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { isOnline } = useNetworkStatus()

  const pendingActions = useState<PendingTripAction[]>('trip-queue:items', () => [])
  const syncing = useState<boolean>('trip-queue:syncing', () => false)
  const lastSyncError = useState<string | null>('trip-queue:last-error', () => null)

  const pendingTripCount = computed(() => pendingActions.value.length)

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
      capturadaEm: params.capturadaEm,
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

  function hasPendingCheckin(stopId: string): boolean {
    return pendingActions.value.some(
      (item) => item.actionType === 'stop_checkin' && item.stopId === stopId,
    )
  }

  function getPendingPhotosForTrip(tripId: string): PendingTripAction[] {
    return pendingActions.value.filter(
      (item) =>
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
            const { error: stopErr } = await supabase
              .from('paradas_viagem')
              .update({
                checkin_em: item.checkinEm,
                checkin_odo_km: item.checkinOdoKm,
                latitude: item.latitude,
                longitude: item.longitude,
              })
              .eq('id', item.stopId)
              .eq('user_id', uid)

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
          } else {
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
    refreshTripQueue,
    uploadTripPhoto,
    enqueueStopCheckin,
    enqueueTripPhoto,
    hasPendingCheckin,
    getPendingPhotosForTrip,
    syncPendingTripActions,
  }
}

