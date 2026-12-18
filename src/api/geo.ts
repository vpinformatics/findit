import { config } from '@/lib/config'
import { haversineKm } from '@/lib/utils'
import type { Locality } from '@/types/db'

export interface Place { label: string; lat: number; lng: number; source: 'locality' | 'geoapify'; kind?: string }

export function nearestLocality(lat: number, lng: number, localities: Locality[], maxKm = 6): Locality | null {
  let best: Locality | null = null, bestD = Infinity
  for (const l of localities) {
    if (l.kind === 'landmark' || l.kind === 'transit' || l.kind === 'campus') continue
    const d = haversineKm([lat, lng], [l.lat, l.lng])
    if (d < bestD) { best = l; bestD = d }
  }
  return best && bestD <= maxKm ? best : null
}

/**
 * Place search. Always searches the built-in locality/landmark table (works offline of any API key);
 * additionally uses Geoapify autocomplete when VITE_GEOAPIFY_API_KEY is configured.
 */
export async function searchPlaces(query: string, localities: Locality[], center: [number, number], signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const local: Place[] = localities
    .filter((l) => l.name.toLowerCase().includes(q))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
    .slice(0, 6).map((l) => ({ label: `${l.name}, Ahmedabad`, lat: l.lat, lng: l.lng, source: 'locality', kind: l.kind }))
  if (!config.geoapifyKey) return local
  try {
    const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete')
    url.search = new URLSearchParams({
      text: query, apiKey: config.geoapifyKey, limit: '5', format: 'json', lang: 'en',
      filter: `circle:${center[1]},${center[0]},60000`, bias: `proximity:${center[1]},${center[0]}`,
    }).toString()
    const res = await fetch(url, { signal })
    if (!res.ok) return local
    const json = await res.json() as { results?: { formatted: string; lat: number; lon: number }[] }
    const remote: Place[] = (json.results ?? []).map((r) => ({ label: r.formatted, lat: r.lat, lng: r.lon, source: 'geoapify' }))
    return [...local, ...remote].slice(0, 9)
  } catch { return local }
}

export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<string | null> {
  if (!config.geoapifyKey) return null
  try {
    const res = await fetch(`https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&format=json&apiKey=${config.geoapifyKey}`, { signal })
    if (!res.ok) return null
    const j = await res.json() as { results?: { suburb?: string; neighbourhood?: string; street?: string }[] }
    const r = j.results?.[0]
    return r?.suburb ?? r?.neighbourhood ?? r?.street ?? null
  } catch { return null }
}

export interface Route { coordinates: [number, number][]; distanceKm: number; durationMin: number }

/** OpenRouteService walking directions (only when VITE_ORS_API_KEY is set). */
export async function walkingRoute(from: [number, number], to: [number, number]): Promise<Route | null> {
  if (!config.orsKey) return null
  try {
    const res = await fetch('https://api.openrouteservice.org/v2/directions/foot-walking/geojson', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: config.orsKey },
      body: JSON.stringify({ coordinates: [[from[1], from[0]], [to[1], to[0]]] }),
    })
    if (!res.ok) return null
    const j = await res.json() as { features: { geometry: { coordinates: [number, number][] }; properties: { summary: { distance: number; duration: number } } }[] }
    const f = j.features[0]
    return { coordinates: f.geometry.coordinates.map(([x, y]) => [y, x]), distanceKm: f.properties.summary.distance / 1000, durationMin: f.properties.summary.duration / 60 }
  } catch { return null }
}

/** Fallback when no routing key exists: open the OpenStreetMap directions page. */
export const osmDirectionsUrl = (to: [number, number], from?: [number, number]) =>
  `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${from ? `${from[0]}%2C${from[1]}` : ''}%3B${to[0]}%2C${to[1]}`
