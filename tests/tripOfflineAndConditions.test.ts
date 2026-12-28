import { describe, expect, it } from 'vitest'
import {
  buildOfflineStopGpsLinks,
  detectClientPlatform,
  isShortGoogleMapsUrl,
  parseGoogleMapsDirectionsUrl,
  parseGoogleMapsPointInput,
} from '../app/utils/tripOfflineGps'
import {
  classifyWeatherSeverity,
  sanitizeRouteConditionsPayload,
} from '../app/utils/tripRouteConditions'

describe('tripOfflineGps', () => {
  const userMapsUrl =
    'https://www.google.com/maps/dir/R.+Santa+Gertr%C3%BAdes,+60+-+Vila+Nasser,+Campo+Grande+-+MS,+79116-570/MS-338,+1617,+Santa+Rita+do+Pardo+-+MS,+79690-000/Pres.+Epit%C3%A1cio,+Presidente+Epit%C3%A1cio+-+SP,+19470-000/Maring%C3%A1,+PR/@-21.8991677,-55.8788935,7z/data=!3m1!4b1!4m26!4m25!1m5!1m1!1s0x9486e78e4220beb7:0x88db962f5106add7!2m2!1d-54.6383886!2d-20.4173495!1m5!1m1!1s0x948fdda606a18f4b:0x6ae8501337840b5c!2m2!1d-52.8262239!2d-21.3030269!1m5!1m1!1s0x949198d3d62b07bb:0xf9741c78c31014d2!2m2!1d-52.1096427!2d-21.7668575!1m5!1m1!1s0x94ecd6ee42618c1f:0xc356592828e03925!2m2!1d-51.9330558!2d-23.4209995!3e0?entry=ttu&g_ep=EgoyMDI2MTIxNi4wIKXMDSoASAFQAw%3D%3D'

  it('extrai os 4 pontos com latitude/longitude corretas (!1d=lng, !2d=lat) do link do Google Maps', () => {
    const waypoints = parseGoogleMapsDirectionsUrl(userMapsUrl)
    expect(waypoints).toHaveLength(4)

    expect(waypoints[0]?.label).toContain('Campo Grande')
    expect(waypoints[0]?.latitude).toBeCloseTo(-20.41735, 5)
    expect(waypoints[0]?.longitude).toBeCloseTo(-54.638389, 5)

    expect(waypoints[1]?.label).toContain('Santa Rita do Pardo')
    expect(waypoints[1]?.latitude).toBeCloseTo(-21.303027, 5)
    expect(waypoints[1]?.longitude).toBeCloseTo(-52.826224, 5)

    expect(waypoints[2]?.label).toContain('Presidente Epitácio')
    expect(waypoints[2]?.latitude).toBeCloseTo(-21.766858, 5)
    expect(waypoints[2]?.longitude).toBeCloseTo(-52.109643, 5)

    expect(waypoints[3]?.label).toContain('Maringá')
    expect(waypoints[3]?.latitude).toBeCloseTo(-23.421, 5)
    expect(waypoints[3]?.longitude).toBeCloseTo(-51.933056, 5)
  })

  it('suporta URLs ?api=1&origin=...&destination=...&waypoints=...', () => {
    const url =
      'https://www.google.com/maps/dir/?api=1&origin=-20.4173,-54.6383&waypoints=-21.3030,-52.8262&destination=-23.4210,-51.9331'
    const waypoints = parseGoogleMapsDirectionsUrl(url)
    expect(waypoints).toEqual([
      { label: '-20.4173,-54.6383', latitude: -20.4173, longitude: -54.6383 },
      { label: '-21.3030,-52.8262', latitude: -21.303, longitude: -52.8262 },
      { label: '-23.4210,-51.9331', latitude: -23.421, longitude: -51.9331 },
    ])
  })

  it('retorna array vazio para URLs inválidas ou fora do Google Maps', () => {
    expect(parseGoogleMapsDirectionsUrl('')).toEqual([])
    expect(parseGoogleMapsDirectionsUrl('https://example.com/rota')).toEqual([])
    expect(parseGoogleMapsDirectionsUrl('texto-invalido')).toEqual([])
  })

  it('detecta plataforma corretamente pelo userAgent', () => {
    expect(detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android')
    expect(detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios')
    expect(detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('desktop')
  })

  it('gera deep links nativos de GPS offline por plataforma (Android, iOS, Desktop e geo:)', () => {
    const stop = {
      nome: 'Santa Rita do Pardo',
      localizacao: 'MS-338, 1617',
      latitude: -21.303027,
      longitude: -52.826224,
    }

    const android = buildOfflineStopGpsLinks(stop, 'Mozilla/5.0 (Linux; Android 14)')
    expect(android.hasCoordinates).toBe(true)
    expect(android.nativeGoogleMapsUrl).toBe('google.navigation:q=-21.303027,-52.826224&mode=d')
    expect(android.geoUriUrl).toBe('geo:-21.303027,-52.826224?q=-21.303027,-52.826224(Santa%20Rita%20do%20Pardo)')

    const ios = buildOfflineStopGpsLinks(stop, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')
    expect(ios.nativeGoogleMapsUrl).toBe('comgooglemaps://?daddr=-21.303027,-52.826224&directionsmode=driving')

    const desktop = buildOfflineStopGpsLinks(stop, 'Mozilla/5.0 (Windows NT 10.0)')
    expect(desktop.nativeGoogleMapsUrl).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-21.303027,-52.826224&travelmode=driving',
    )
    expect(desktop.wazeUrl).toBe('https://waze.com/ul?ll=-21.303027,-52.826224&navigate=yes')
  })

  it('faz fallback por texto quando a parada não tem coordenadas', () => {
    const links = buildOfflineStopGpsLinks(
      { nome: 'Posto Central', localizacao: 'Maringá, PR', latitude: null, longitude: null },
      'Mozilla/5.0 (Linux; Android 14)',
    )
    expect(links.hasCoordinates).toBe(false)
    expect(links.nativeGoogleMapsUrl).toBe('google.navigation:q=Maring%C3%A1%2C%20PR&mode=d')
    expect(links.geoUriUrl).toBe('geo:0,0?q=Maring%C3%A1%2C%20PR')
    expect(links.webGoogleMapsUrl).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Maring%C3%A1%2C%20PR&travelmode=driving',
    )
  })

  it('aceita campos de TripStopRecord (titulo e local_busca) com e sem coordenadas', () => {
    const withCoords = buildOfflineStopGpsLinks(
      {
        titulo: 'Auto Posto R.A Ipiranga',
        local_busca: 'Santa Rita do Pardo, MS',
        latitude: -21.303027,
        longitude: -52.826224,
      },
      'Mozilla/5.0 (Linux; Android 14)',
    )
    expect(withCoords.hasCoordinates).toBe(true)
    expect(withCoords.nativeGoogleMapsUrl).toBe('google.navigation:q=-21.303027,-52.826224&mode=d')
    expect(withCoords.geoUriUrl).toBe(
      'geo:-21.303027,-52.826224?q=-21.303027,-52.826224(Auto%20Posto%20R.A%20Ipiranga)',
    )
    expect(withCoords.webGoogleMapsUrl).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-21.303027,-52.826224&travelmode=driving',
    )
    expect(withCoords.wazeUrl).toBe('https://waze.com/ul?ll=-21.303027,-52.826224&navigate=yes')

    const withoutCoords = buildOfflineStopGpsLinks(
      {
        titulo: 'Parada do Café',
        local_busca: 'Bataguassu, MS',
        latitude: null,
        longitude: null,
      },
      'Mozilla/5.0 (Linux; Android 14)',
    )
    expect(withoutCoords.hasCoordinates).toBe(false)
    expect(withoutCoords.nativeGoogleMapsUrl).toBe('google.navigation:q=Bataguassu%2C%20MS&mode=d')
    expect(withoutCoords.geoUriUrl).toBe('geo:0,0?q=Bataguassu%2C%20MS')
    expect(withoutCoords.webGoogleMapsUrl).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Bataguassu%2C%20MS&travelmode=driving',
    )
    expect(withoutCoords.wazeUrl).toBe('https://waze.com/ul?q=Bataguassu%2C%20MS&navigate=yes')
  })

  it('extrai ponto único exato (!3d!4d, lat/lng direto, ?q= e /@lat,lng) e detecta link curto', () => {
    expect(isShortGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ')).toBe(true)
    expect(isShortGoogleMapsUrl('https://goo.gl/maps/xyz789')).toBe(true)
    expect(isShortGoogleMapsUrl('https://www.google.com/maps/place/teste')).toBe(false)

    // Pino exato (!3d<lat>!4d<lng>) deve ter prioridade sobre /@<lat>,<lng>
    const placeUrl =
      'https://www.google.com/maps/place/Auto+Posto+da+Ponte/@-21.7700,-52.1100,15z/data=!4m6!3m5!1s0x1:0x2!8m2!3d-21.780123!4d-52.152456'
    expect(parseGoogleMapsPointInput(placeUrl)).toEqual({
      latitude: -21.780123,
      longitude: -52.152456,
    })

    expect(parseGoogleMapsPointInput('-21.7801, -52.1524')).toEqual({
      latitude: -21.7801,
      longitude: -52.1524,
    })
    expect(parseGoogleMapsPointInput('-21.7801; -52.1524')).toEqual({
      latitude: -21.7801,
      longitude: -52.1524,
    })
    expect(
      parseGoogleMapsPointInput('https://www.google.com/maps?q=-21.303027,-52.826224'),
    ).toEqual({
      latitude: -21.303027,
      longitude: -52.826224,
    })
    expect(
      parseGoogleMapsPointInput('https://www.google.com/maps/@-20.41735,-54.638389,17z'),
    ).toEqual({
      latitude: -20.41735,
      longitude: -54.638389,
    })
    expect(parseGoogleMapsPointInput('texto sem coordenada')).toBeNull()
  })
})

describe('tripRouteConditions', () => {
  it('classifica severidade climática (chuva_forte, chuva_moderada, tempo_firme)', () => {
    expect(classifyWeatherSeverity(30, 80, 20)).toBe('chuva_forte')
    expect(classifyWeatherSeverity(16, 75, 10)).toBe('chuva_forte')
    expect(classifyWeatherSeverity(0, 10, 60)).toBe('chuva_forte')
    expect(classifyWeatherSeverity(8, 30, 15)).toBe('chuva_moderada')
    expect(classifyWeatherSeverity(1, 55, 10)).toBe('chuva_moderada')
    expect(classifyWeatherSeverity(0, 20, 40)).toBe('chuva_moderada')
    expect(classifyWeatherSeverity(0.5, 15, 18)).toBe('tempo_firme')
  })

  it('sanitiza JSON envolvido em markdown e promove status geral se houver trecho interditado', () => {
    const raw = `Aqui está o boletim:
\`\`\`json
{
  "overall_status": "normal",
  "resumo": "Ponte em reparo emergencial na MS-040.",
  "trechos": [
    {
      "trecho": "Campo Grande -> Santa Rita do Pardo",
      "rodovia": "MS-040",
      "status": "INTERDITADO",
      "motivo": "Erosão por chuvas intensas.",
      "desvio_sugerido": "BR-262 via Ribas do Rio Pardo",
      "atualizado_em": "26/12/2026"
    }
  ],
  "disclaimer": "Confirme pela PRF (191)."
}
\`\`\``

    const parsed = sanitizeRouteConditionsPayload(raw)
    expect(parsed.overall_status).toBe('interditado')
    expect(parsed.trechos).toHaveLength(1)
    expect(parsed.trechos[0]?.status).toBe('interditado')
    expect(parsed.trechos[0]?.rodovia).toBe('MS-040')
    expect(parsed.disclaimer).toBe('Confirme pela PRF (191).')
  })

  it('faz fallback seguro quando Gemini retorna texto livre inválido', () => {
    const parsed = sanitizeRouteConditionsPayload('Resposta sem JSON estruturado')
    expect(parsed.overall_status).toBe('atencao')
    expect(parsed.trechos).toEqual([])
    expect(parsed.resumo).toContain('Resposta sem JSON estruturado')
  })
})

