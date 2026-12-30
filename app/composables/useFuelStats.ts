import type { Database } from '~/types/database.types'
import {
  calculateFuelHistory,
  type CalculatedFuelItem,
  type FuelEntryRecord,
  type VehicleFuelSummary,
} from '~/utils/fuelCalculations'

const ENTRIES_CACHE_PREFIX = 'meus_veiculos:cache:entries:'

const inFlightEntriesFetch = new Map<string, Promise<FuelEntryRecord[]>>()

function readEntriesCache(uid: string, vehicleId: string): FuelEntryRecord[] | null {
  if (!import.meta.client || !uid || !vehicleId) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${ENTRIES_CACHE_PREFIX}${uid}:${vehicleId}`)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as FuelEntryRecord[]) : null
  } catch {
    return null
  }
}

function writeEntriesCache(uid: string, vehicleId: string, list: FuelEntryRecord[]) {
  if (!import.meta.client || !uid || !vehicleId) {
    return
  }
  try {
    localStorage.setItem(`${ENTRIES_CACHE_PREFIX}${uid}:${vehicleId}`, JSON.stringify(list))
  } catch {
    // Ignora falha de quota/armazenamento privado no localStorage
  }
}

const EMPTY_SUMMARY: VehicleFuelSummary = {
  totalRegistros: 0,
  ultimoOdoKm: null,
  primeiroOdoKm: null,
  distanciaTotalKm: 0,
  totalLitros: 0,
  totalGasto: 0,
  mediaGeralKmPorL: null,
  custoMedioPorKm: null,
  ultimoConsumoKmPorL: null,
  pendentesFaltaPainel: 0,
  temParcialPendente: false,
}

export function useFuelStats() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()
  const { activeVehicle } = useActiveVehicle()
  const {
    pendingItems,
    updatePendingOdo,
    removePendingItem,
    getPendingItem,
    enqueueSyncedEntryPatch,
  } = useFuelQueue()

  const remoteEntries = useState<FuelEntryRecord[]>('fuel-stats:remote', () => [])
  const loadedVehicleId = useState<string | null>('fuel-stats:loaded-vehicle-id', () => null)
  const loading = useState<boolean>('fuel-stats:loading', () => false)
  const error = useState<string | null>('fuel-stats:error', () => null)

  const hasLoadedActiveVehicle = computed(() => {
    return Boolean(activeVehicle.value && loadedVehicleId.value === activeVehicle.value.id)
  })

  function hydrateEntriesFromCache(
    vehicleId = activeVehicle.value?.id,
    uidOverride = userId.value,
  ): boolean {
    if (!uidOverride || !vehicleId) {
      return false
    }
    const cached = readEntriesCache(uidOverride, vehicleId)
    if (!cached) {
      return false
    }
    remoteEntries.value = cached
    loadedVehicleId.value = vehicleId
    return true
  }

  async function fetchEntries(vehicleId = activeVehicle.value?.id): Promise<FuelEntryRecord[]> {
    const uid = userId.value
    if (!uid || !vehicleId) {
      remoteEntries.value = []
      loadedVehicleId.value = null
      return []
    }

    const requestKey = `${uid}:${vehicleId}`
    const existing = inFlightEntriesFetch.get(requestKey)
    if (existing) {
      return existing
    }

    if (loadedVehicleId.value !== vehicleId) {
      hydrateEntriesFromCache(vehicleId, uid)
    }

    if (import.meta.client && !navigator.onLine) {
      if (loadedVehicleId.value !== vehicleId) {
        remoteEntries.value = []
        loadedVehicleId.value = vehicleId
      }
      error.value = null
      return remoteEntries.value
    }

    loading.value = true
    error.value = null

    const requestPromise = (async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('abastecimentos')
          .select(
            'id, veiculo_id, viagem_id, parada_id, data_hora, odo_km, litros, preco_litro, valor_pago, tanque_cheio, tipo_combustivel, falta_painel, posto_nome, observacoes, pressao_dianteiro_psi, pressao_traseiro_psi, bateria_volts, avg_painel, foto_bomba_url, foto_painel_url, sync_status, created_at',
          )
          .eq('user_id', uid)
          .eq('veiculo_id', vehicleId)
          .order('data_hora', { ascending: true })
          .order('odo_km', { ascending: true, nullsFirst: false })

        if (queryError) {
          throw queryError
        }

        const rows = data ?? []
        writeEntriesCache(uid, vehicleId, rows)

        const currentActiveId = activeVehicle.value?.id
        if (!currentActiveId || currentActiveId === vehicleId) {
          remoteEntries.value = rows
          loadedVehicleId.value = vehicleId
        }
        return rows
      } catch (err) {
        const hasLoadedCache = loadedVehicleId.value === vehicleId
        const isOffline = import.meta.client && !navigator.onLine
        if (hasLoadedCache && isOffline) {
          error.value = null
        } else {
          error.value = err instanceof Error ? err.message : 'Erro ao buscar abastecimentos.'
        }
        return remoteEntries.value
      } finally {
        loading.value = false
        inFlightEntriesFetch.delete(requestKey)
      }
    })()

    inFlightEntriesFetch.set(requestKey, requestPromise)
    return requestPromise
  }

  const combinedEntries = computed<FuelEntryRecord[]>(() => {
    const vehicleId = activeVehicle.value?.id
    if (!vehicleId) {
      return []
    }

    const byId = new Map<string, FuelEntryRecord>()

    for (const entry of remoteEntries.value) {
      if (entry.veiculo_id === vehicleId) {
        byId.set(entry.id, entry)
      }
    }

    for (const pending of pendingItems.value) {
      if (pending.payload.veiculo_id !== vehicleId) {
        continue
      }
      // Sempre sobrescreve: edições offline de registros já sincronizados aparecem na hora
      byId.set(pending.id, {
        id: pending.id,
        veiculo_id: pending.payload.veiculo_id,
        viagem_id: pending.payload.viagem_id ?? null,
        parada_id: pending.payload.parada_id ?? null,
        data_hora: pending.payload.data_hora,
        odo_km: pending.payload.odo_km ?? null,
        litros: pending.payload.litros ?? null,
        preco_litro: pending.payload.preco_litro ?? null,
        valor_pago: Number(pending.payload.valor_pago),
        tanque_cheio: pending.payload.tanque_cheio ?? true,
        tipo_combustivel: pending.payload.tipo_combustivel ?? null,
        falta_painel: pending.payload.falta_painel ?? false,
        posto_nome: pending.payload.posto_nome ?? null,
        observacoes: pending.payload.observacoes ?? null,
        pressao_dianteiro_psi: pending.payload.pressao_dianteiro_psi ?? null,
        pressao_traseiro_psi: pending.payload.pressao_traseiro_psi ?? null,
        bateria_volts: pending.payload.bateria_volts ?? null,
        avg_painel: pending.payload.avg_painel ?? null,
        foto_bomba_url: pending.payload.foto_bomba_url ?? null,
        foto_painel_url: pending.payload.foto_painel_url ?? null,
        sync_status: 'pending',
        created_at: pending.createdAtLocal,
      })
    }

    return Array.from(byId.values())
  })

  const calculation = computed<{ items: CalculatedFuelItem[]; summary: VehicleFuelSummary }>(() => {
    const vehicleId = activeVehicle.value?.id
    if (!vehicleId) {
      return { items: [], summary: EMPTY_SUMMARY }
    }
    return calculateFuelHistory(combinedEntries.value, vehicleId)
  })

  const historyDescending = computed<CalculatedFuelItem[]>(() => {
    return calculation.value.items.slice().reverse()
  })

  const summary = computed<VehicleFuelSummary>(() => calculation.value.summary)

  async function updateMissingOdo(entryId: string, odoKm: number): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const updatedLocally = await updatePendingOdo(entryId, odoKm)
    if (updatedLocally) {
      return
    }

    const foundRemote = remoteEntries.value.find((e) => e.id === entryId) ?? null
    const enqueueRemoteFallback = async (lastErr?: string | null): Promise<boolean> => {
      if (!foundRemote) {
        return false
      }
      await enqueueSyncedEntryPatch(
        entryId,
        {
          veiculo_id: foundRemote.veiculo_id,
          viagem_id: foundRemote.viagem_id ?? null,
          parada_id: foundRemote.parada_id ?? null,
          data_hora: foundRemote.data_hora,
          odo_km: odoKm,
          litros: foundRemote.litros,
          preco_litro: foundRemote.preco_litro,
          valor_pago: Number(foundRemote.valor_pago),
          tanque_cheio: foundRemote.tanque_cheio,
          tipo_combustivel: foundRemote.tipo_combustivel,
          falta_painel: false,
          posto_nome: foundRemote.posto_nome,
          observacoes: foundRemote.observacoes,
          pressao_dianteiro_psi: foundRemote.pressao_dianteiro_psi ?? null,
          pressao_traseiro_psi: foundRemote.pressao_traseiro_psi ?? null,
          bateria_volts: foundRemote.bateria_volts ?? null,
          avg_painel: foundRemote.avg_painel ?? null,
          foto_bomba_url: foundRemote.foto_bomba_url,
          foto_painel_url: foundRemote.foto_painel_url,
        },
        undefined,
        lastErr,
      )
      return true
    }

    if (import.meta.client && !navigator.onLine) {
      const ok = await enqueueRemoteFallback()
      if (!ok) {
        throw new Error('Registro não encontrado no cache offline.')
      }
      return
    }

    try {
      const { error: updateError } = await Promise.race([
        supabase
          .from('abastecimentos')
          .update({
            odo_km: odoKm,
            falta_painel: false,
          })
          .eq('id', entryId)
          .eq('user_id', uid),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tempo limite de conexão esgotado.')), 7_000),
        ),
      ])

      if (updateError) {
        throw updateError
      }

      await fetchEntries(activeVehicle.value?.id)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha de conexão ao atualizar odômetro.'
      const ok = await enqueueRemoteFallback(msg)
      if (!ok) {
        throw err
      }
    }
  }

  async function deleteFuelEntry(entry: FuelEntryRecord): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const removedLocally = await removePendingItem(entry.id)
    if (removedLocally) {
      return
    }

    const pathsToRemove = [entry.foto_bomba_url, entry.foto_painel_url].filter(
      (path): path is string => typeof path === 'string' && path.length > 0,
    )

    if (pathsToRemove.length > 0) {
      try {
        await supabase.storage.from('abastecimentos-fotos').remove(pathsToRemove)
      } catch {
        // Nao bloqueia a exclusao do registro se o arquivo nao existir mais no Storage
      }
    }

    const { error: deleteError } = await supabase
      .from('abastecimentos')
      .delete()
      .eq('id', entry.id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    await fetchEntries(activeVehicle.value?.id)
  }

  async function getSignedPhotoUrls(entry: FuelEntryRecord): Promise<{
    bombaUrl: string | null
    painelUrl: string | null
    isLocalBlob: boolean
  }> {
    const pending = await getPendingItem(entry.id)
    if (pending) {
      return {
        bombaUrl: pending.bombaBlob ? URL.createObjectURL(pending.bombaBlob) : null,
        painelUrl: pending.painelBlob ? URL.createObjectURL(pending.painelBlob) : null,
        isLocalBlob: true,
      }
    }

    let bombaUrl: string | null = null
    let painelUrl: string | null = null

    if (entry.foto_bomba_url) {
      const { data } = await supabase.storage
        .from('abastecimentos-fotos')
        .createSignedUrl(entry.foto_bomba_url, 300)
      bombaUrl = data?.signedUrl ?? null
    }

    if (entry.foto_painel_url) {
      const { data } = await supabase.storage
        .from('abastecimentos-fotos')
        .createSignedUrl(entry.foto_painel_url, 300)
      painelUrl = data?.signedUrl ?? null
    }

    return {
      bombaUrl,
      painelUrl,
      isLocalBlob: false,
    }
  }

  const calculatedItems = computed<CalculatedFuelItem[]>(() => calculation.value.items)

  return {
    remoteEntries: readonly(remoteEntries),
    loadedVehicleId: readonly(loadedVehicleId),
    hasLoadedActiveVehicle,
    loading: readonly(loading),
    error: readonly(error),
    combinedEntries,
    calculatedItems,
    historyDescending,
    summary,
    hydrateEntriesFromCache,
    fetchEntries,
    updateMissingOdo,
    deleteFuelEntry,
    getSignedPhotoUrls,
  }
}

