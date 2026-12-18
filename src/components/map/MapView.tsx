import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Circle, MapContainer, Marker, Polyline, Popup, useMap } from 'react-leaflet'
import L, { type Map as LeafletMap, type Marker as LeafletMarker } from 'leaflet'
import { Link } from 'react-router-dom'
import { Crosshair, Flame, Layers, Loader2, Maximize2, Minimize2, MapPinOff, Navigation, TriangleAlert } from 'lucide-react'
import { Badge, TypeBadge } from '@/components/ui'
import { ItemThumb } from '@/components/items/ItemCard'
import { BaseTiles, type BaseLayer } from './BaseTiles'
import { HeatLayer } from './HeatLayer'
import { jitter, pinIcon, userIcon } from './markers'
import { LOCATION_MESSAGES, useLocation } from '@/contexts/LocationContext'
import { useCatalog } from '@/contexts/CatalogContext'
import { cn, formatDate, formatDistance, haversineKm, timeAgo } from '@/lib/utils'
import type { PublicItem } from '@/types/db'

function FlyController({ target }: { target: { center: [number, number]; zoom?: number; nonce: number } | null }) {
  const map = useMap()
  useEffect(() => { if (target) map.flyTo(target.center, target.zoom ?? Math.max(map.getZoom(), 15), { duration: 0.8 }) }, [target, map])
  return null
}

export function ItemPopup({ item, distanceKm }: { item: PublicItem; distanceKm?: number | null }) {
  const { categoryLabel } = useCatalog()
  return (
    <div className="w-[260px]">
      <div className="relative h-28 overflow-hidden rounded-t-2xl bg-ink-800"><ItemThumb item={item} />
        <div className="absolute left-2.5 top-2.5"><TypeBadge type={item.item_type} /></div>
      </div>
      <div className="space-y-1.5 p-3.5">
        <h3 className="line-clamp-1 font-display text-[15px] font-semibold text-white">{item.title}</h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{item.description}</p>
        <div className="flex flex-wrap items-center gap-1.5 pt-1"><Badge>{categoryLabel(item.category)}</Badge>{item.colour && <Badge className="capitalize">{item.colour}</Badge>}</div>
        <p className="text-[11px] text-slate-400">{item.locality}{item.landmark ? ` · ${item.landmark}` : ''}</p>
        <p className="text-[11px] text-slate-500">{item.item_type === 'lost' ? 'Lost' : 'Found'} {formatDate(item.event_date)} · reported {timeAgo(item.created_at)}{distanceKm != null ? ` · ${formatDistance(distanceKm)} away` : ''}</p>
        <p className="text-[10px] text-slate-500">Approximate location (≈300 m)</p>
        <Link to={`/item/${item.id}`} className="mt-1 block rounded-lg bg-brand-gradient py-2 text-center text-xs font-semibold text-white">View details</Link>
      </div>
    </div>
  )
}

interface MapViewProps {
  items: PublicItem[]
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  flyTo?: { center: [number, number]; zoom?: number; nonce: number } | null
  isFullscreen?: boolean
  onToggleFullscreen?: () => void
  loading?: boolean
  route?: [number, number][] | null
  className?: string
  children?: ReactNode            // extra glass panels rendered over the map
  controlsClassName?: string
  showHeatToggle?: boolean
  compact?: boolean
  openPopupId?: { id: string; nonce: number } | null
  nearbyRadiusKm?: number
}

export function MapView({ items, selectedId, onSelect, flyTo, isFullscreen, onToggleFullscreen, loading, route, className, children, controlsClassName, showHeatToggle = true, compact, openPopupId, nearbyRadiusKm }: MapViewProps) {
  const { city } = useCatalog()
  const loc = useLocation()
  const [map, setMap] = useState<LeafletMap | null>(null)
  const [layer, setLayer] = useState<BaseLayer>('dark')
  const [heat, setHeat] = useState(false)
  const [tileErrors, setTileErrors] = useState(0)
  const center: [number, number] = [city.center_lat, city.center_lng]
  const markerRefs = useRef<Record<string, LeafletMarker>>({})
  useEffect(() => {
    if (!openPopupId) return
    const t = setTimeout(() => markerRefs.current[openPopupId.id]?.openPopup(), 900)
    return () => clearTimeout(t)
  }, [openPopupId])

  const locate = useCallback(async () => {
    const c = await loc.request()
    if (c && map) map.flyTo(c, 15, { duration: 0.9 })
  }, [loc, map])

  const points = useMemo(() => items.map((i) => [i.latitude, i.longitude] as [number, number]), [items])
  const selected = items.find((i) => i.id === selectedId)
  useEffect(() => { setTileErrors(0) }, [layer])
  const locMsg = LOCATION_MESSAGES[loc.status]

  return (
    <div className={cn('map-main relative h-full w-full overflow-hidden', className)}>
      <MapContainer ref={setMap} center={center} zoom={city.default_zoom} minZoom={5} zoomControl={false} className="h-full w-full" preferCanvas
        worldCopyJump aria-label="Interactive map of lost and found reports">
        <BaseTiles layer={layer} onError={() => setTileErrors((n) => n + 1)} />
        <ZoomPosition />
        <FlyController target={flyTo ?? null} />
        {heat && <HeatLayer points={points} />}
        {!heat && items.map((it) => {
          const [dLat, dLng] = jitter(it.id)
          return (
            <Marker key={it.id} ref={(m) => { if (m) markerRefs.current[it.id] = m; else delete markerRefs.current[it.id] }} position={[it.latitude + dLat, it.longitude + dLng]} icon={pinIcon(it.item_type, it.id === selectedId)}
              eventHandlers={{ click: () => onSelect?.(it.id), popupclose: () => onSelect?.(null) }}>
              <Popup closeButton autoPanPadding={[40, 90]} minWidth={260}>
                <ItemPopup item={it} distanceKm={loc.coords ? haversineKm(loc.coords, [it.latitude, it.longitude]) : null} />
              </Popup>
            </Marker>
          )
        })}
        {selected && !heat && <Circle center={[selected.latitude, selected.longitude]} radius={220} pathOptions={{ color: selected.item_type === 'lost' ? '#f43f5e' : '#10b981', weight: 1.5, fillOpacity: 0.12, dashArray: '4 6' }} />}
        {route && route.length > 1 && <Polyline positions={route} pathOptions={{ color: '#5f94ff', weight: 5, opacity: 0.9 }} />}
        {loc.coords && <>
          <Marker position={loc.coords} icon={userIcon} interactive={false} zIndexOffset={1000} />
          {nearbyRadiusKm ? <Circle center={loc.coords} radius={nearbyRadiusKm * 1000} pathOptions={{ color: '#5f94ff', weight: 1.5, fillOpacity: 0.05, dashArray: '6 8' }} /> : null}
          {loc.accuracy && loc.accuracy < 2000 && <Circle center={loc.coords} radius={loc.accuracy} pathOptions={{ color: '#3d7bff', weight: 1, fillOpacity: 0.08 }} />}
        </>}
      </MapContainer>

      {/* floating glass controls */}
      <div className={cn('absolute right-3 z-[500] flex flex-col gap-2', compact ? 'top-3' : 'top-20 sm:top-24', controlsClassName)}>
        <CtrlButton label={loc.status === 'requesting' ? 'Locating…' : 'Locate me'} onClick={locate} active={loc.status === 'granted'}>
          {loc.status === 'requesting' ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <Crosshair className="h-4.5 w-4.5" />}</CtrlButton>
        <CtrlButton label={layer === 'dark' ? 'Switch to standard map' : 'Switch to dark map'} onClick={() => setLayer((l) => (l === 'dark' ? 'standard' : 'dark'))}><Layers className="h-4.5 w-4.5" /></CtrlButton>
        {showHeatToggle && <CtrlButton label={heat ? 'Show markers' : 'Show heatmap'} onClick={() => setHeat((h) => !h)} active={heat}><Flame className="h-4.5 w-4.5" /></CtrlButton>}
        {onToggleFullscreen && <CtrlButton label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={onToggleFullscreen}>{isFullscreen ? <Minimize2 className="h-4.5 w-4.5" /> : <Maximize2 className="h-4.5 w-4.5" />}</CtrlButton>}
        <CtrlButton label="Recenter" onClick={() => map?.flyTo(center, city.default_zoom, { duration: 0.8 })}><Navigation className="h-4.5 w-4.5" /></CtrlButton>
      </div>

      {/* legend */}
      <div className="glass-strong pointer-events-none absolute bottom-6 right-3 z-[500] hidden items-center gap-3 px-3 py-2 text-xs text-slate-300 sm:flex">
        {heat ? <span className="inline-flex items-center gap-1.5"><Flame className="h-3.5 w-3.5 text-amber-300" />Report density</span> : <>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-lost-500" />Lost</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-found-500" />Found</span></>}
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand-500 ring-2 ring-white/70" />You</span>
      </div>

      {/* status banners */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[500] flex flex-col items-center gap-2 px-3">
        {locMsg && loc.status !== 'requesting' && (
          <div role="alert" className="glass-strong pointer-events-auto flex max-w-md items-start gap-2.5 px-4 py-3 text-xs text-slate-200"><MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{locMsg}</div>)}
        {tileErrors >= 4 && (
          <div role="alert" className="glass-strong pointer-events-auto flex max-w-md items-start gap-2.5 px-4 py-3 text-xs text-slate-200"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            Map tiles could not be loaded (network or tile-server problem). Reports are still shown; try the other map style.</div>)}
      </div>
      {loading && <div className="absolute inset-0 z-[400] grid place-items-center bg-ink-950/40 backdrop-blur-[2px]"><span className="glass-strong inline-flex items-center gap-2 px-4 py-2.5 text-sm"><Loader2 className="h-4 w-4 animate-spin text-brand-400" />Loading reports…</span></div>}
      {children}
    </div>
  )
}

function ZoomPosition() {
  const map = useMap()
  useEffect(() => {
    // zoom buttons: bottom-right (above the legend), clear of the list panel; cleaned up synchronously so StrictMode can't duplicate it
    const z = L.control.zoom({ position: 'bottomright' })
    z.addTo(map)
    return () => { z.remove() }
  }, [map])
  return null
}

function CtrlButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={active}
      className={cn('glass-strong grid h-10 w-10 place-items-center rounded-xl text-slate-200 transition hover:bg-brand-500/25 hover:text-white', active && 'bg-brand-500/30 text-white shadow-glow')}>{children}</button>
  )
}
