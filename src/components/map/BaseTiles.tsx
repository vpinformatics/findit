import { TileLayer } from 'react-leaflet'
import { config } from '@/lib/config'

export type BaseLayer = 'dark' | 'standard'

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
/**
 * No API key required: OpenStreetMap raster tiles. The "dark" style is the same tiles with a CSS filter (see `.tiles-dark` in
 * index.css) because hosted dark basemaps (CARTO, Stadia, MapTiler…) need an API key. Set VITE_MAP_TILE_URL to use your own
 * provider for the dark style, e.g. https://api.maptiler.com/maps/dataviz-dark/{z}/{x}/{y}.png?key=YOUR_KEY (then no filter is applied).
 * NOTE: tile.openstreetmap.org is intended for light use – for production traffic use a commercial/self-hosted tile provider.
 */
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export function BaseTiles({ layer, onError }: { layer: BaseLayer; onError?: () => void }) {
  const custom = layer === 'dark' && config.tileUrl
  const url = custom ? config.tileUrl : OSM_URL
  const className = layer === 'dark' && !custom ? 'tiles-dark' : undefined
  return <TileLayer key={`${layer}-${url}`} url={url} attribution={config.tileAttribution || OSM_ATTRIBUTION} maxZoom={19} detectRetina className={className} eventHandlers={{ tileerror: () => onError?.() }} />
}
