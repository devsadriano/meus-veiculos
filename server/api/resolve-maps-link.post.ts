import { serverSupabaseUser } from '#supabase/server'
import { parseGoogleMapsPointInput } from '~/utils/tripOfflineGps'

interface ResolveMapsLinkBody {
  url?: string
}

const ALLOWED_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'www.google.com',
  'www.google.com.br',
  'maps.google.com',
  'maps.google.com.br',
])

const MAX_HTML_SNIPPET_BYTES = 150_000

function isAllowedMapsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol !== 'https:') {
      return null
    }
    const host = parsed.hostname.toLowerCase()
    if (!ALLOWED_HOSTS.has(host)) {
      return null
    }
    if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps')) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export default defineEventHandler(
  async (
    event,
  ): Promise<{
    resolvedUrl: string
    latitude: number | null
    longitude: number | null
  }> => {
    const user = await serverSupabaseUser(event)
    if (!user?.sub) {
      throw createError({
        statusCode: 401,
        statusMessage: 'UNAUTHORIZED',
        message: 'Usuário não autenticado.',
      })
    }

    const body = await readBody<ResolveMapsLinkBody>(event)
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : ''
    const validated = isAllowedMapsUrl(rawUrl)
    if (!validated) {
      throw createError({
        statusCode: 400,
        statusMessage: 'INVALID_MAPS_URL',
        message: 'Use um link HTTPS válido do Google Maps (maps.app.goo.gl ou google.com/maps).',
      })
    }

    const direct = parseGoogleMapsPointInput(validated.toString())
    if (direct) {
      return {
        resolvedUrl: validated.toString(),
        latitude: direct.latitude,
        longitude: direct.longitude,
      }
    }

    try {
      const response = await fetch(validated.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': 'MeusVeiculosPWA/1.0 (https://meus-veiculos-eta.vercel.app)',
          'Accept-Language': 'pt-BR',
        },
      })

      const finalUrl = response.url || validated.toString()
      const fromFinalUrl = parseGoogleMapsPointInput(finalUrl)
      if (fromFinalUrl) {
        return {
          resolvedUrl: finalUrl,
          latitude: fromFinalUrl.latitude,
          longitude: fromFinalUrl.longitude,
        }
      }

      // Fallback leve: lê apenas os primeiros ~150 KB procurando meta canonical / og:image / center=
      const text = (await response.text()).slice(0, MAX_HTML_SNIPPET_BYTES)
      const metaCenterMatch = text.match(/center=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i)
      if (metaCenterMatch) {
        const lat = Number(metaCenterMatch[1])
        const lng = Number(metaCenterMatch[2])
        if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          return {
            resolvedUrl: finalUrl,
            latitude: Number(lat.toFixed(6)),
            longitude: Number(lng.toFixed(6)),
          }
        }
      }

      const canonicalMatch = text.match(/https:\/\/(?:www\.)?google\.[^"'\s>]*\/maps\/[^"'\s>]+/i)
      if (canonicalMatch?.[0]) {
        const decoded = canonicalMatch[0].replace(/&amp;/g, '&')
        const fromCanonical = parseGoogleMapsPointInput(decoded)
        if (fromCanonical) {
          return {
            resolvedUrl: decoded,
            latitude: fromCanonical.latitude,
            longitude: fromCanonical.longitude,
          }
        }
      }

      return {
        resolvedUrl: finalUrl,
        latitude: null,
        longitude: null,
      }
    } catch {
      throw createError({
        statusCode: 502,
        statusMessage: 'MAPS_RESOLVE_FAILED',
        message: 'Não foi possível abrir o link curto do Google Maps. Tente colar o link completo ou as coordenadas.',
      })
    }
  },
)

