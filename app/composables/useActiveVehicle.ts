import type { Database, Tables, TablesInsert, TablesUpdate } from '~/types/database.types'

export type Vehicle = Tables<'veiculos'>
export type VehicleInsert = TablesInsert<'veiculos'>
export type VehicleUpdate = TablesUpdate<'veiculos'>

const STORAGE_KEY = 'meus_veiculos:active_vehicle_id'
const VEHICLES_CACHE_PREFIX = 'meus_veiculos:cache:vehicles:'

let inFlightVehiclesFetch: { uid: string; promise: Promise<Vehicle[]> } | null = null

function readVehiclesCache(uid: string): Vehicle[] | null {
  if (!import.meta.client || !uid) {
    return null
  }
  try {
    const raw = localStorage.getItem(`${VEHICLES_CACHE_PREFIX}${uid}`)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Vehicle[]) : null
  } catch {
    return null
  }
}

function writeVehiclesCache(uid: string, list: Vehicle[]) {
  if (!import.meta.client || !uid) {
    return
  }
  try {
    localStorage.setItem(`${VEHICLES_CACHE_PREFIX}${uid}`, JSON.stringify(list))
  } catch {
    // Ignora falha de quota/armazenamento privado no localStorage
  }
}

export function useActiveVehicle() {
  const supabase = useSupabaseClient<Database>()
  const { effectiveUserId: userId } = useOfflineUserId()

  const vehicles = useState<Vehicle[]>('active-vehicle:list', () => [])
  const activeVehicleId = useState<string | null>('active-vehicle:id', () => null)
  const loading = useState<boolean>('active-vehicle:loading', () => false)
  const initialized = useState<boolean>('active-vehicle:initialized', () => false)
  const error = useState<string | null>('active-vehicle:error', () => null)

  const activeVehicle = computed<Vehicle | null>(() => {
    if (vehicles.value.length === 0) {
      return null
    }

    if (activeVehicleId.value) {
      const match = vehicles.value.find((v) => v.id === activeVehicleId.value)
      if (match) {
        return match
      }
    }

    return vehicles.value.find((v) => v.is_default) ?? vehicles.value[0] ?? null
  })

  function persistActiveId(id: string | null) {
    if (!import.meta.client) {
      return
    }
    try {
      if (id) {
        localStorage.setItem(STORAGE_KEY, id)
      } else {
        localStorage.removeItem(STORAGE_KEY)
      }
    } catch {
      // Ignora erro de acesso ao localStorage em navegacao privada restrita
    }
  }

  function readPersistedActiveId(): string | null {
    if (!import.meta.client) {
      return null
    }
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  function selectVehicle(id: string) {
    const exists = vehicles.value.some((v) => v.id === id)
    if (!exists) {
      return
    }
    activeVehicleId.value = id
    persistActiveId(id)
  }

  function resolveActiveVehicle(list: Vehicle[]) {
    if (list.length === 0) {
      activeVehicleId.value = null
      persistActiveId(null)
      return
    }

    const storedId = readPersistedActiveId()
    if (storedId && list.some((v) => v.id === storedId)) {
      activeVehicleId.value = storedId
      return
    }

    const defaultVehicle = list.find((v) => v.is_default) ?? list[0]
    if (defaultVehicle) {
      activeVehicleId.value = defaultVehicle.id
      persistActiveId(defaultVehicle.id)
    }
  }

  function getPreferredVehicleId(): string | null {
    return activeVehicle.value?.id ?? readPersistedActiveId()
  }

  function hydrateVehiclesFromCache(
    uidOverride?: string | null,
    options?: { markInitializedOnMiss?: boolean },
  ): Vehicle | null {
    const uid = uidOverride ?? userId.value
    if (!uid) {
      return null
    }
    const cached = readVehiclesCache(uid)
    if (!cached) {
      if (options?.markInitializedOnMiss) {
        initialized.value = true
      }
      return null
    }
    vehicles.value = cached
    resolveActiveVehicle(cached)
    initialized.value = true
    return activeVehicle.value
  }

  async function fetchVehicles(force = false): Promise<Vehicle[]> {
    const uid = userId.value
    if (!uid) {
      vehicles.value = []
      activeVehicleId.value = null
      initialized.value = false
      error.value = null
      return []
    }

    if (initialized.value && !force) {
      return vehicles.value
    }

    if (import.meta.client && !navigator.onLine) {
      hydrateVehiclesFromCache(uid, { markInitializedOnMiss: true })
      error.value = null
      return vehicles.value
    }

    if (inFlightVehiclesFetch && inFlightVehiclesFetch.uid === uid) {
      return inFlightVehiclesFetch.promise
    }

    if (!initialized.value) {
      hydrateVehiclesFromCache(uid)
    }

    loading.value = true
    error.value = null

    const requestPromise = (async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('veiculos')
          .select('*')
          .eq('user_id', uid)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: true })

        if (queryError) {
          throw queryError
        }

        const list = data ?? []
        vehicles.value = list
        resolveActiveVehicle(list)
        writeVehiclesCache(uid, list)
        return list
      } catch (err) {
        const hasOfflineCache = vehicles.value.length > 0 || initialized.value
        const isOffline = import.meta.client && !navigator.onLine
        if (hasOfflineCache && isOffline) {
          error.value = null
        } else {
          const message = err instanceof Error ? err.message : 'Erro ao carregar veículos.'
          error.value = message
        }
        return vehicles.value
      } finally {
        loading.value = false
        initialized.value = true
        if (inFlightVehiclesFetch?.uid === uid) {
          inFlightVehiclesFetch = null
        }
      }
    })()

    inFlightVehiclesFetch = { uid, promise: requestPromise }
    return requestPromise
  }

  async function createVehicle(payload: Omit<VehicleInsert, 'user_id'>): Promise<Vehicle> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const shouldBeDefault = Boolean(payload.is_default) || vehicles.value.length === 0

    if (shouldBeDefault) {
      const { error: resetError } = await supabase
        .from('veiculos')
        .update({ is_default: false })
        .eq('user_id', uid)
        .eq('is_default', true)

      if (resetError) {
        throw resetError
      }
    }

    const { data, error: insertError } = await supabase
      .from('veiculos')
      .insert({
        ...payload,
        user_id: uid,
        is_default: shouldBeDefault,
      })
      .select('*')
      .single()

    if (insertError || !data) {
      throw insertError ?? new Error('Não foi possível cadastrar o veículo.')
    }

    await fetchVehicles(true)
    selectVehicle(data.id)
    return data
  }

  async function setDefaultVehicle(id: string): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    const { error: resetError } = await supabase
      .from('veiculos')
      .update({ is_default: false })
      .eq('user_id', uid)
      .eq('is_default', true)

    if (resetError) {
      throw resetError
    }

    const { error: updateError } = await supabase
      .from('veiculos')
      .update({ is_default: true })
      .eq('id', id)
      .eq('user_id', uid)

    if (updateError) {
      throw updateError
    }

    await fetchVehicles(true)
    selectVehicle(id)
  }

  async function updateVehicle(
    id: string,
    payload: Omit<VehicleUpdate, 'id' | 'user_id'>,
  ): Promise<Vehicle> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    if (payload.is_default === true) {
      const { error: resetError } = await supabase
        .from('veiculos')
        .update({ is_default: false })
        .eq('user_id', uid)
        .eq('is_default', true)
        .neq('id', id)

      if (resetError) {
        throw resetError
      }
    }

    const { data, error: updateError } = await supabase
      .from('veiculos')
      .update(payload)
      .eq('id', id)
      .eq('user_id', uid)
      .select('*')
      .single()

    if (updateError || !data) {
      throw updateError ?? new Error('Não foi possível atualizar o veículo.')
    }

    const wasActive = activeVehicleId.value === id
    await fetchVehicles(true)
    if (wasActive) {
      selectVehicle(data.id)
    }
    return data
  }

  async function deleteVehicle(id: string): Promise<void> {
    const uid = userId.value
    if (!uid) {
      throw new Error('Usuário não autenticado.')
    }

    try {
      const folder = `${uid}/${id}`
      const { data: files } = await supabase.storage.from('abastecimentos-fotos').list(folder)
      if (files && files.length > 0) {
        const paths = files.map((file) => `${folder}/${file.name}`)
        await supabase.storage.from('abastecimentos-fotos').remove(paths)
      }
    } catch {
      // Nao bloqueia a exclusao do veiculo caso nao haja fotos no bucket
    }

    const { error: deleteError } = await supabase
      .from('veiculos')
      .delete()
      .eq('id', id)
      .eq('user_id', uid)

    if (deleteError) {
      throw deleteError
    }

    if (readPersistedActiveId() === id) {
      persistActiveId(null)
    }
    if (activeVehicleId.value === id) {
      activeVehicleId.value = null
    }

    const remaining = await fetchVehicles(true)
    const firstRemaining = remaining[0]
    if (firstRemaining && !remaining.some((v) => v.is_default)) {
      await setDefaultVehicle(firstRemaining.id)
    }
  }

  return {
    vehicles: readonly(vehicles),
    activeVehicle,
    activeVehicleId: readonly(activeVehicleId),
    loading: readonly(loading),
    initialized: readonly(initialized),
    error: readonly(error),
    fetchVehicles,
    hydrateVehiclesFromCache,
    getPreferredVehicleId,
    selectVehicle,
    createVehicle,
    updateVehicle,
    deleteVehicle,
    setDefaultVehicle,
  }
}

