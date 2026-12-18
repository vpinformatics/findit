import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, ZoomControl, Marker, useMap, useMapEvents } from 'react-leaflet'
import { Crosshair, Loader2, MapPin, Search } from 'lucide-react'
import { BaseTiles } from './BaseTiles'
import { pinIcon, userIcon } from './markers'
import { useCatalog } from '@/contexts/CatalogContext'
import { LOCATION_MESSAGES, useLocation } from '@/contexts/LocationContext'
import { nearestLocality, searchPlaces, type Place } from '@/api/geo'
import { Button } from '@/components/ui'
import { cn, debounce } from '@/lib/utils'

export interface LatLng { lat: number; lng: number }

function ClickHandler({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) })
  return null
}
function Fly({ to }: { to: { p: LatLng; nonce: number } | null }) {
  const map = useMap()
  useEffect(() => { if (to) map.flyTo([to.p.lat, to.p.lng], Math.max(map.getZoom(), 16), { duration: 0.7 }) }, [to, map])
  return null
}
function Invalidate() { const map = useMap(); useEffect(() => { const t = setTimeout(() => map.invalidateSize(), 250); return () => clearTimeout(t) }, [map]); return null }

interface Props {
  value: LatLng | null
  onChange: (p: LatLng, meta?: { locality?: string; label?: string }) => void
  error?: string | null
  className?: string
}

/** Pick a position by clicking, dragging the pin, searching a locality/landmark, or (explicitly) using GPS. */
export function MapPicker({ value, onChange, error, className }: Props) {
  const { city, localities } = useCatalog()
  const loc = useLocation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [searching, setSearching] = useState(false)
  const [fly, setFly] = useState<{ p: LatLng; nonce: number } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const center: [number, number] = [city.center_lat, city.center_lng]

  const emit = useCallback((p: LatLng, label?: string, fromSearch = false) => {
    const near = nearestLocality(p.lat, p.lng, localities)
    onChange(p, { locality: near?.name, label: fromSearch ? label : undefined })
  }, [localities, onChange])

  const runSearch = useMemo(() => debounce(async (q: string) => {
    abort.current?.abort(); abort.current = new AbortController()
    setSearching(true)
    const r = await searchPlaces(q, localities, center, abort.current.signal)
    setResults(r); setSearching(false)
  }, 250), [localities, center[0], center[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (query.trim().length >= 2) runSearch(query); else setResults([]) }, [query, runSearch])

  const pick = (p: Place) => {
    const ll = { lat: p.lat, lng: p.lng }
    setFly({ p: ll, nonce: Date.now() }); emit(ll, p.label, true); setQuery(''); setResults([])
  }
  const useGps = async () => {
    const c = await loc.request()
    if (c) { const ll = { lat: c[0], lng: c[1] }; setFly({ p: ll, nonce: Date.now() }); emit(ll) }
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div className={cn('relative h-[340px] overflow-hidden rounded-2xl border bg-ink-850', error ? 'border-lost-400/60' : 'border-white/10')}>
        <MapContainer center={value ? [value.lat, value.lng] : center} zoom={value ? 16 : city.default_zoom} minZoom={5} className="h-full w-full" zoomControl={false}>
        <ZoomControl position="bottomright" />
          <BaseTiles layer="dark" />
          <Invalidate />
          <ClickHandler onPick={(p) => emit(p)} />
          <Fly to={fly} />
          {value && <Marker position={[value.lat, value.lng]} icon={pinIcon('picker')} draggable eventHandlers={{ dragend: (e) => { const m = e.target.getLatLng(); emit({ lat: m.lat, lng: m.lng }) } }} />}
          {loc.coords && <Marker position={loc.coords} icon={userIcon} interactive={false} />}
        </MapContainer>

        <div className="absolute inset-x-3 top-3 z-[500]">
          <div className="glass-strong flex items-center gap-2 px-3 py-1.5">
            {searching ? <Loader2 className="h-4 w-4 animate-spin text-brand-400" /> : <Search className="h-4 w-4 text-slate-400" />}
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search locality or landmark – e.g. Vastrapur Lake" aria-label="Search a place"
              className="h-8 w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none" />
            <button type="button" onClick={useGps} aria-label="Use my current location" title="Use my current location"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white">
              {loc.status === 'requesting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}</button>
          </div>
          {results.length > 0 && (
            <ul role="listbox" className="glass-strong mt-1.5 max-h-56 overflow-y-auto p-1.5">
              {results.map((r, i) => (
                <li key={`${r.label}-${i}`}><button type="button" role="option" aria-selected={false} onClick={() => pick(r)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-200 hover:bg-white/10"><MapPin className="h-4 w-4 shrink-0 text-brand-400" /><span className="truncate">{r.label}</span>
                  {r.source === 'locality' && <span className="ml-auto shrink-0 text-[10px] uppercase text-slate-500">{r.kind}</span>}</button></li>))}
            </ul>)}
        </div>
        {!value && <p className="pointer-events-none absolute inset-x-0 bottom-4 z-[400] text-center"><span className="glass-strong inline-block px-3 py-1.5 text-xs text-slate-200">Tap the map to drop a pin · drag it to fine-tune</span></p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>{value ? <>Selected: <span className="font-mono text-slate-200">{value.lat.toFixed(5)}, {value.lng.toFixed(5)}</span></> : 'No location selected yet'}</span>
        <span className="text-slate-500">Only an approximate (~300 m) area is shown publicly.</span>
      </div>
      {error && <p role="alert" className="text-xs text-lost-400">{error}</p>}
      {(loc.status === 'denied' || loc.status === 'unavailable' || loc.status === 'timeout') && <p role="alert" className="text-xs text-amber-300">{LOCATION_MESSAGES[loc.status]}</p>}
      {value && <Button variant="ghost" size="sm" onClick={() => { const c = center; setFly({ p: { lat: c[0], lng: c[1] }, nonce: Date.now() }) }}>Recenter on {city.name}</Button>}
    </div>
  )
}
