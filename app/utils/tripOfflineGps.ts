export interface ParsedMapsWaypoint {
  label: string
  latitude: number | null
  longitude: number | null
}

export type ClientPlatform = 'android' | 'ios' | 'desktop'

export interface OfflineStopGpsLinks {
  hasCoordinates: boolean
  nativeGoogleMapsUrl: string
  geoUriUrl: string
  webGoogleMapsUrl: string
  wazeUrl: string
}

function parseFiniteCoord(raw: string | undefined | null, min: number, max: number): number | null {
  if (!raw) return null
  const num = Number(raw.trim())
  if (!Number.isFinite(num) || num < min || num > max) return null
  return Number(num.toFixed(6))
}

function parseLatLngPairText(text: string): { latitude: number; longitude: number } | null {
  const match = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
  if (!match) return null
  const latitude = parseFiniteCoord(match[1], -90, 90)
  const longitude = parseFiniteCoord(match[2], -180, 180)
  if (latitude === null || longitude === null) return null
  return { latitude, longitude }
}

function decodeSegmentLabel(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/g, ' ')).trim()
  } catch {
    return segment.replace(/\+/g, ' ').trim()
  }
}

/**
 * Parses Google Maps directions URLs into ordered waypoints with optional coordinates.
 * Supports:
 * - Path format: /maps/dir/<origin>/<wp1>/.../<destination>/@lat,lng,z/data=...!1d<lng>!2d<lat>...
 * - Query format: ?api=1&origin=...&destination=...&waypoints=a|b|c
 */
export function parseGoogleMapsDirectionsUrl(rawUrl: string): ParsedMapsWaypoint[] {
  const trimmed = rawUrl.trim()
  if (!trimmed) return []

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return []
  }

  const host = url.hostname.toLowerCase()
  const isGoogleMapsHost =
    host.includes('google.') && (url.pathname.includes('/maps') || host.startsWith('maps.'))
  if (!isGoogleMapsHost) return []

  // Query format (?api=1&origin=...&destination=...&waypoints=...)
  const originParam = url.searchParams.get('origin')
  const destinationParam = url.searchParams.get('destination')
  const waypointsParam = url.searchParams.get('waypoints')
  if (originParam || destinationParam) {
    const rawItems: string[] = []
    if (originParam) rawItems.push(originParam)
    if (waypointsParam) {
      rawItems.push(
        ...waypointsParam
          .split('|')
          .map(item => item.trim())
          .filter(Boolean)
      )
    }
    if (destinationParam) rawItems.push(destinationParam)

    return rawItems.map((item) => {
      const label = decodeSegmentLabel(item)
      const pair = parseLatLngPairText(label)
      return {
        label,
        latitude: pair?.latitude ?? null,
        longitude: pair?.longitude ?? null
      }
    })
  }

  // Path format (/maps/dir/<seg1>/<seg2>/.../@.../data=...)
  const dirMatch = url.pathname.match(/\/maps\/dir\/(.+)/i)
  if (!dirMatch || !dirMatch[1]) return []

  const rawSegments = dirMatch[1].split('/').filter(Boolean)
  const labels: string[] = []
  let dataSegment = ''

  for (const seg of rawSegments) {
    if (seg.startsWith('@')) continue
    if (seg.startsWith('data=')) {
      dataSegment = seg.slice(5)
      break
    }
    if (seg === 'am=t') continue
    const decoded = decodeSegmentLabel(seg)
    if (decoded) labels.push(decoded)
  }

  if (labels.length === 0) return []

  // Note: Google Maps data= uses !1d<longitude>!2d<latitude> (lng BEFORE lat!).
  const coords: Array<{ latitude: number; longitude: number }> = []
  const coordSource = dataSegment || url.pathname
  const pairRegex = /!1d(-?\d+(?:\.\d+)?)!2d(-?\d+(?:\.\d+)?)/g
  let m: RegExpExecArray | null
  while ((m = pairRegex.exec(coordSource)) !== null) {
    const longitude = parseFiniteCoord(m[1], -180, 180)
    const latitude = parseFiniteCoord(m[2], -90, 90)
    if (latitude !== null && longitude !== null) {
      coords.push({ latitude, longitude })
    }
  }

  return labels.map((label, idx) => {
    const directPair = parseLatLngPairText(label)
    if (directPair) {
      return {
        label,
        latitude: directPair.latitude,
        longitude: directPair.longitude
      }
    }
    const extracted = coords.length === labels.length ? coords[idx] : coords[idx]
    return {
      label,
      latitude: extracted?.latitude ?? null,
      longitude: extracted?.longitude ?? null
    }
  })
}

export function detectClientPlatform(userAgent?: string): ClientPlatform {
  const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase()
  if (ua.includes('android')) return 'android'
  if (/iphone|ipad|ipod/.test(ua)) return 'ios'
  return 'desktop'
}

export interface StopGpsTarget {
  nome?: string | null
  localizacao?: string | null
  latitude?: number | null
  longitude?: number | null
}

/**
 * Generates native offline-compatible navigation deep links for a single stop.
 * Offline Google Maps only routes point-to-point using coordinates.
 */
export function buildOfflineStopGpsLinks(
  stop: StopGpsTarget,
  userAgent?: string
): OfflineStopGpsLinks {
  const platform = detectClientPlatform(userAgent)
  const label = (stop.nome || stop.localizacao || 'Destino').trim()
  const encodedLabel = encodeURIComponent(label)
  const lat = parseFiniteCoord(stop.latitude != null ? String(stop.latitude) : null, -90, 90)
  const lng = parseFiniteCoord(stop.longitude != null ? String(stop.longitude) : null, -180, 180)
  const hasCoordinates = lat !== null && lng !== null

  if (hasCoordinates) {
    const coordStr = `${lat},${lng}`
    const webGoogleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${coordStr}&travelmode=driving`
    const nativeGoogleMapsUrl =
      platform === 'android'
        ? `google.navigation:q=${coordStr}&mode=d`
        : platform === 'ios'
          ? `comgooglemaps://?daddr=${coordStr}&directionsmode=driving`
          : webGoogleMapsUrl
    const geoUriUrl = `geo:${coordStr}?q=${coordStr}(${encodedLabel})`
    const wazeUrl = `https://waze.com/ul?ll=${coordStr}&navigate=yes`

    return {
      hasCoordinates: true,
      nativeGoogleMapsUrl,
      geoUriUrl,
      webGoogleMapsUrl,
      wazeUrl
    }
  }

  const queryText = (stop.localizacao || stop.nome || '').trim()
  const encodedQuery = encodeURIComponent(queryText)
  const webGoogleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodedQuery}&travelmode=driving`
  const nativeGoogleMapsUrl =
    platform === 'android'
      ? `google.navigation:q=${encodedQuery}&mode=d`
      : platform === 'ios'
        ? `comgooglemaps://?daddr=${encodedQuery}&directionsmode=driving`
        : webGoogleMapsUrl
  const geoUriUrl = `geo:0,0?q=${encodedQuery}`
  const wazeUrl = `https://waze.com/ul?q=${encodedQuery}&navigate=yes`

  return {
    hasCoordinates: false,
    nativeGoogleMapsUrl,
    geoUriUrl,
    webGoogleMapsUrl,
    wazeUrl
  }
}

