import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Database, TablesInsert, TablesUpdate } from '~/types/database.types'

export interface PendingFuelQueueItem {
  id: string
  payload: TablesInsert<'abastecimentos'>
  bombaBlob: Blob | null
  painelBlob: Blob | null
  createdAtLocal: string
  lastError: string | null
}

interface FuelQueueDB extends DBSchema {
  pending_fuel_entries: {
    key: string
    value: PendingFuelQueueItem
  }
}

type FuelInsertPayload = Omit<TablesInsert<'abastecimentos'>, 'id' | 'user_id' | 'sync_status'>

const DB_NAME = 'meus-veiculos-db'
const DB_VERSION = 1
const STORE_NAME = 'pending_fuel_entries'
const STORAGE_BUCKET = 'abastecimentos-fotos'

let dbPromise: Promise<IDBPDatabase<FuelQueueDB>> | null = null

function getQueueDb(): Promise<IDBPDatabase<FuelQueueDB>> {
  if (!import.meta.client) {
    throw new Error('IndexedDB indisponível fora do navegador.')
  }
  if (!dbPromise) {
    dbPromise = openDB<FuelQueueDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
      },
    })
  }
  return dbPromise
}

/** Remove Proxies reativos do Vue antes de gravar no IndexedDB (evita DataCloneError). */
function clonePlainPayload<T>(payload: T): T {
  return JSON.parse(JSON.stringify(payload)) as T
}

function withNetworkTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Tempo limite de conexão esgotado.'))
    }, ms)
    Promise.resolve(promise).then(
      (val) => {
        clearTimeout(timer)
        resolve(val)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

export function useFuelQueue() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { isOnline, setPendingSyncCount } = useNetworkStatus()
  const { triggerVehicleAlertCheck } = usePushNotifications()

  const pendingItems = useState<PendingFuelQueueItem[]>('fuel-queue:items', () => [])
  const syncing = useState<boolean>('fuel-queue:syncing', () => false)
  const lastSyncError = useState<string | null>('fuel-queue:last-error', () => null)

  async function refreshQueue(): Promise<PendingFuelQueueItem[]> {
    if (!import.meta.client) {
      return []
    }
    try {
      const db = await getQueueDb()
      const all = await db.getAll(STORE_NAME)
      const uid = userId.value
      const filtered = uid ? all.filter((item) => item.payload.user_id === uid) : []
      filtered.sort((a, b) => a.createdAtLocal.localeCompare(b.createdAtLocal))
      pendingItems.value = filtered
      setPendingSyncCount(filtered.length)
      return filtered
    } catch {
      return pendingItems.value
    }
  }

  async function uploadPhotoToPrivateBucket(
    uid: string,
    vehicleId: string,
    entryId: string,
    kind: 'bomba' | 'painel',
    blob: Blob,
  ): Promise<string> {
    const path = `${uid}/${vehicleId}/${entryId}-${kind}.jpg`
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    })

    if (error) {
      throw error
    }

    return path
  }

  async function persistItemLocally(item: PendingFuelQueueItem): Promise<void> {
    const db = await getQueueDb()
    await db.put(STORE_NAME, {
      id: item.id,
      payload: clonePlainPayload(item.payload),
      bombaBlob: item.bombaBlob,
      painelBlob: item.painelBlob,
      createdAtLocal: item.createdAtLocal,
      lastError: item.lastError,
    })
    await refreshQueue()
  }

  async function removeItemLocally(id: string): Promise<void> {
    const db = await getQueueDb()
    await db.delete(STORE_NAME, id)
  }

  async function saveFuelEntry(params: {
    payload: FuelInsertPayload
    bombaBlob?: Blob | null
    painelBlob?: Blob | null
  }): Promise<{ id: string; status: 'synced' | 'pending'; errorMessage?: string }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não identificado neste aparelho. Faça login com internet uma vez.')
    }

    const id = crypto.randomUUID()
    const basePayload: TablesInsert<'abastecimentos'> = {
      ...params.payload,
      id,
      user_id: uid,
    }

    if (isOnline.value) {
      const hasPhotos = Boolean(params.bombaBlob || params.painelBlob)
      try {
        await withNetworkTimeout(
          (async () => {
            let fotoBombaUrl = basePayload.foto_bomba_url ?? null
            let fotoPainelUrl = basePayload.foto_painel_url ?? null

            if (params.bombaBlob) {
              fotoBombaUrl = await uploadPhotoToPrivateBucket(
                uid,
                basePayload.veiculo_id,
                id,
                'bomba',
                params.bombaBlob,
              )
            }

            if (params.painelBlob) {
              fotoPainelUrl = await uploadPhotoToPrivateBucket(
                uid,
                basePayload.veiculo_id,
                id,
                'painel',
                params.painelBlob,
              )
            }

            const { error } = await supabase
              .from('abastecimentos')
              .upsert(
                {
                  ...basePayload,
                  foto_bomba_url: fotoBombaUrl,
                  foto_painel_url: fotoPainelUrl,
                  sync_status: 'synced',
                },
                { onConflict: 'id' },
              )

            if (error) {
              throw error
            }
          })(),
          hasPhotos ? 12_000 : 7_000,
        )

        if (basePayload.odo_km !== null || basePayload.bateria_volts !== null) {
          void triggerVehicleAlertCheck(basePayload.veiculo_id)
        }

        return { id, status: 'synced' }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Falha de conexão ao sincronizar.'
        await persistItemLocally({
          id,
          payload: {
            ...basePayload,
            sync_status: 'pending',
          },
          bombaBlob: params.bombaBlob ?? null,
          painelBlob: params.painelBlob ?? null,
          createdAtLocal: new Date().toISOString(),
          lastError: message,
        })
        return { id, status: 'pending', errorMessage: message }
      }
    }

    await persistItemLocally({
      id,
      payload: {
        ...basePayload,
        sync_status: 'pending',
      },
      bombaBlob: params.bombaBlob ?? null,
      painelBlob: params.painelBlob ?? null,
      createdAtLocal: new Date().toISOString(),
      lastError: null,
    })

    return { id, status: 'pending' }
  }

  async function updatePendingOdo(entryId: string, odoKm: number): Promise<boolean> {
    if (!import.meta.client) {
      return false
    }
    const db = await getQueueDb()
    const item = await db.get(STORE_NAME, entryId)
    if (!item) {
      return false
    }

    item.payload = clonePlainPayload({
      ...item.payload,
      odo_km: odoKm,
      falta_painel: false,
    })
    await db.put(STORE_NAME, item)
    await refreshQueue()
    return true
  }

  async function getPendingItem(entryId: string): Promise<PendingFuelQueueItem | null> {
    if (!import.meta.client) {
      return null
    }
    const db = await getQueueDb()
    return (await db.get(STORE_NAME, entryId)) ?? null
  }

  async function updatePendingItem(
    entryId: string,
    update: {
      payload: Partial<TablesInsert<'abastecimentos'>>
      bombaBlob?: Blob | null
      painelBlob?: Blob | null
    },
  ): Promise<boolean> {
    if (!import.meta.client) {
      return false
    }
    const db = await getQueueDb()
    const existing = await db.get(STORE_NAME, entryId)
    if (!existing) {
      return false
    }

    existing.payload = clonePlainPayload({
      ...existing.payload,
      ...update.payload,
    })
    if (update.bombaBlob !== undefined) {
      existing.bombaBlob = update.bombaBlob
    }
    if (update.painelBlob !== undefined) {
      existing.painelBlob = update.painelBlob
    }
    await db.put(STORE_NAME, existing)
    await refreshQueue()
    return true
  }

  async function removePendingItem(entryId: string): Promise<boolean> {
    if (!import.meta.client) {
      return false
    }
    const db = await getQueueDb()
    const existing = await db.get(STORE_NAME, entryId)
    if (!existing) {
      return false
    }
    await db.delete(STORE_NAME, entryId)
    await refreshQueue()
    return true
  }

  /**
   * Enfileira offline a edição de um abastecimento já sincronizado.
   * A sincronização usa upsert por `id`, então o registro remoto é atualizado ao reconectar.
   */
  async function enqueueSyncedEntryPatch(
    existingId: string,
    fullPayload: FuelInsertPayload,
    blobs?: { bombaBlob?: Blob | null; painelBlob?: Blob | null },
    lastError?: string | null,
  ): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não identificado neste aparelho.')
    }
    const existingPending = await getPendingItem(existingId)
    await persistItemLocally({
      id: existingId,
      payload: {
        ...fullPayload,
        id: existingId,
        user_id: uid,
        sync_status: 'pending',
      },
      bombaBlob:
        blobs?.bombaBlob !== undefined && blobs.bombaBlob !== null
          ? blobs.bombaBlob
          : (existingPending?.bombaBlob ?? null),
      painelBlob:
        blobs?.painelBlob !== undefined && blobs.painelBlob !== null
          ? blobs.painelBlob
          : (existingPending?.painelBlob ?? null),
      createdAtLocal: existingPending?.createdAtLocal ?? new Date().toISOString(),
      lastError: lastError ?? null,
    })
  }

  async function updateFuelEntry(
    entryId: string,
    params: {
      payload: TablesUpdate<'abastecimentos'> & { veiculo_id: string }
      bombaBlob?: Blob | null
      painelBlob?: Blob | null
      existingPhotoUrls?: {
        foto_bomba_url?: string | null
        foto_painel_url?: string | null
      }
    },
  ): Promise<{ status: 'synced' | 'pending' }> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não identificado neste aparelho.')
    }

    const updatedPending = await updatePendingItem(entryId, {
      payload: params.payload as Partial<TablesInsert<'abastecimentos'>>,
      bombaBlob: params.bombaBlob,
      painelBlob: params.painelBlob,
    })

    if (updatedPending) {
      return { status: 'pending' }
    }

    const buildFallbackInsertPayload = (): FuelInsertPayload => ({
      ...(params.payload as FuelInsertPayload),
      veiculo_id: params.payload.veiculo_id,
      data_hora: params.payload.data_hora ?? new Date().toISOString(),
      valor_pago: params.payload.valor_pago ?? 0,
      foto_bomba_url:
        params.payload.foto_bomba_url !== undefined
          ? params.payload.foto_bomba_url
          : (params.existingPhotoUrls?.foto_bomba_url ?? null),
      foto_painel_url:
        params.payload.foto_painel_url !== undefined
          ? params.payload.foto_painel_url
          : (params.existingPhotoUrls?.foto_painel_url ?? null),
    })

    if (!isOnline.value) {
      await enqueueSyncedEntryPatch(entryId, buildFallbackInsertPayload(), {
        bombaBlob: params.bombaBlob ?? null,
        painelBlob: params.painelBlob ?? null,
      })
      return { status: 'pending' }
    }

    const hasPhotos = Boolean(params.bombaBlob || params.painelBlob)
    try {
      await withNetworkTimeout(
        (async () => {
          let fotoBombaUrl = params.payload.foto_bomba_url
          let fotoPainelUrl = params.payload.foto_painel_url

          if (params.bombaBlob) {
            fotoBombaUrl = await uploadPhotoToPrivateBucket(
              uid,
              params.payload.veiculo_id,
              entryId,
              'bomba',
              params.bombaBlob,
            )
          }

          if (params.painelBlob) {
            fotoPainelUrl = await uploadPhotoToPrivateBucket(
              uid,
              params.payload.veiculo_id,
              entryId,
              'painel',
              params.painelBlob,
            )
          }

          const updateBody: TablesUpdate<'abastecimentos'> = {
            ...params.payload,
            ...(fotoBombaUrl !== undefined ? { foto_bomba_url: fotoBombaUrl } : {}),
            ...(fotoPainelUrl !== undefined ? { foto_painel_url: fotoPainelUrl } : {}),
          }

          const { error } = await supabase
            .from('abastecimentos')
            .update(updateBody)
            .eq('id', entryId)
            .eq('user_id', uid)

          if (error) {
            throw error
          }
        })(),
        hasPhotos ? 12_000 : 7_000,
      )

      return { status: 'synced' }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Falha de conexão ao atualizar.'
      await enqueueSyncedEntryPatch(
        entryId,
        buildFallbackInsertPayload(),
        {
          bombaBlob: params.bombaBlob ?? null,
          painelBlob: params.painelBlob ?? null,
        },
        message,
      )
      return { status: 'pending' }
    }
  }

  async function syncPendingEntries(): Promise<{ synced: number; failed: number }> {
    const uid = userId.value
    if (!import.meta.client || !isOnline.value || syncing.value || !uid) {
      return { synced: 0, failed: 0 }
    }

    syncing.value = true
    lastSyncError.value = null
    let synced = 0
    let failed = 0

    try {
      const items = await refreshQueue()
      const db = await getQueueDb()

      for (const item of items) {
        if (item.payload.user_id !== uid) {
          continue
        }

        try {
          let fotoBombaUrl = item.payload.foto_bomba_url ?? null
          let fotoPainelUrl = item.payload.foto_painel_url ?? null

          if (item.bombaBlob) {
            fotoBombaUrl = await uploadPhotoToPrivateBucket(
              uid,
              item.payload.veiculo_id,
              item.id,
              'bomba',
              item.bombaBlob,
            )
          }

          if (item.painelBlob) {
            fotoPainelUrl = await uploadPhotoToPrivateBucket(
              uid,
              item.payload.veiculo_id,
              item.id,
              'painel',
              item.painelBlob,
            )
          }

          const { error } = await supabase
            .from('abastecimentos')
            .upsert(
              {
                ...item.payload,
                foto_bomba_url: fotoBombaUrl,
                foto_painel_url: fotoPainelUrl,
                sync_status: 'synced',
              },
              { onConflict: 'id' },
            )

          if (error) {
            throw error
          }

          await removeItemLocally(item.id)
          synced += 1
          if (item.payload.odo_km !== null || item.payload.bateria_volts !== null) {
            void triggerVehicleAlertCheck(item.payload.veiculo_id)
          }
        } catch (err) {
          failed += 1
          const message = err instanceof Error ? err.message : 'Erro ao sincronizar item.'
          lastSyncError.value = message
          await db.put(STORE_NAME, {
            ...item,
            payload: clonePlainPayload(item.payload),
            lastError: message,
          })
        }
      }

      await refreshQueue()
      return { synced, failed }
    } finally {
      syncing.value = false
    }
  }

  async function linkFuelEntryToStop(
    entryId: string,
    paradaId: string | null,
  ): Promise<{ status: 'synced' | 'pending' }> {
    if (!entryId) {
      return { status: 'synced' }
    }

    const updatedPending = await updatePendingItem(entryId, {
      payload: { parada_id: paradaId },
    })
    if (updatedPending) {
      return { status: 'pending' }
    }

    const uid = userId.value
    if (!isOnline.value || !uid) {
      return { status: 'pending' }
    }

    try {
      const { error } = await withNetworkTimeout(
        supabase
          .from('abastecimentos')
          .update({ parada_id: paradaId })
          .eq('id', entryId)
          .eq('user_id', uid),
        7_000,
      )
      if (error) {
        return { status: 'pending' }
      }
      return { status: 'synced' }
    } catch {
      return { status: 'pending' }
    }
  }

  return {
    pendingItems: readonly(pendingItems),
    syncing: readonly(syncing),
    lastSyncError: readonly(lastSyncError),
    refreshQueue,
    saveFuelEntry,
    updateFuelEntry,
    linkFuelEntryToStop,
    enqueueSyncedEntryPatch,
    updatePendingOdo,
    getPendingItem,
    updatePendingItem,
    removePendingItem,
    syncPendingEntries,
  }
}
