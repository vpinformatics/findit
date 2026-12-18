import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.heat'

/** Density of lost + found reports (approximate public coordinates only). */
export function HeatLayer({ points }: { points: [number, number][] }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    const layer = L.heatLayer(points.map(([a, b]) => [a, b, 0.6] as [number, number, number]), {
      radius: 34, blur: 26, maxZoom: 15, minOpacity: 0.3,
      gradient: { 0.2: '#3d7bff', 0.5: '#8b5cf6', 0.75: '#f43f5e', 1: '#fbbf24' },
    }).addTo(map)
    return () => { map.removeLayer(layer) }
  }, [map, points])
  return null
}
