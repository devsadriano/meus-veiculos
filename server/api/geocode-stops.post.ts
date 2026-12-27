import { serverSupabaseUser } from '#supabase/server'

interface GeocodeItemInput {
  id?: string
  query?: string
}

interface GeocodeStopsBody {
  items?: GeocodeItemInput[]
}

export interface GeocodeResultItem {
  id: string
  latitude: number
  longitude: number
}

const MAX_ITEMS = 15

export default defineEventHandler(async (event): Promise<{ results: GeocodeResultItem[] }> => {
  const user = await serverSupabaseUser(event)
  if (!user?.sub) {
    throw createError({
      statusCode: 401,
      statusMessage: 'UNAUTHORIZED',
      message: 'Usuário não autenticado.',
    })
  }

  const body = await readBody<GeocodeStopsBody>(event)
  const rawItems = Array.isArray(body?.items) ? body.items : []
  const items = rawItems
    .map((item) => ({
      id: typeof item?.id === 'string' ? item.id.trim() : '',
      query: typeof item?.query === 'string' ? item.query.trim().slice(0, 180) : '',
    }))
    .filter((item) => item.id.length > 0 && item.query.length >= 2)
    .slice(0, MAX_ITEMS)

  if (items.length === 0) {
    return { results: [] }
  }

  const results: GeocodeResultItem[] = []

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search')
      url.searchParams.set('format', 'jsonv2')
      url.searchParams.set('limit', '1')
      url.searchParams.set('countrycodes', 'br')
      url.searchParams.set('q', item.query)

      const res = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'MeusVeiculosPWA/1.0 (https://meus-veiculos-eta.vercel.app)',
          'Accept-Language': 'pt-BR',
        },
        signal: AbortSignal.timeout(4000),
      })

      if (res.ok) {
        const payload = (await res.json()) as Array<{ lat?: string; lon?: string }>
        const first = Array.isArray(payload) ? payload[0] : null
        const lat = first?.lat != null ? Number(first.lat) : Number.NaN
        const lng = first?.lon != null ? Number(first.lon) : Number.NaN
        if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          results.push({
            id: item.id,
            latitude: Number(lat.toFixed(6)),
            longitude: Number(lng.toFixed(6)),
          })
        }
      }
    } catch {
      // Falha pontual em uma parada não bloqueia as demais
    }

    if (i < items.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 120))
    }
  }

  return { results }
})

