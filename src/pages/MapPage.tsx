import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Crosshair, MapPin, Navigation, Plus, Search, X } from 'lucide-react'
import { Badge, Button, buttonClass, Segmented, Select, Spinner } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryIcon'
import { ItemThumb } from '@/components/items/ItemCard'
import { MapView } from '@/components/map/MapView'
import { searchPublicItems } from '@/api/items'
import { useAsync } from '@/hooks/useAsync'
import { useFullscreen } from '@/hooks/useFullscreen'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { LOCATION_MESSAGES, useLocation } from '@/contexts/LocationContext'
import { cn, formatDistance, haversineKm, timeAgo } from '@/lib/utils'
import type { ItemType, PublicItem } from '@/types/db'

export default function MapPage() {
  const { t } = useI18n()
  const { categories, categoryLabel, localities, city } = useCatalog()
  const loc = useLocation()
  const shell = useRef<HTMLDivElement>(null)
  const fs = useFullscreen(shell)
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [type, setType] = useState<'all' | ItemType>((params.get('type') as ItemType) || 'all')
  const [category, setCategory] = useState<string | null>(params.get('category'))
  const [radius, setRadius] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [fly, setFly] = useState<{ center: [number, number]; zoom?: number; nonce: number } | null>(null)
  const [popup, setPopup] = useState<{ id: string; nonce: number } | null>(null)
  const [collapsed, setCollapsed] = useState(false)

  const qTrim = q.trim()
  const { data, loading, error, reload } = useAsync(() => searchPublicItems({ type, category, q: qTrim, limit: 500 }), [type, category, qTrim])
  useLiveRefresh(reload, { table: 'report_events', pollMs: 30_000 })      // new reports appear on the map live
  useEffect(() => { const n = new URLSearchParams(); if (qTrim) n.set('q', qTrim); setParams(n, { replace: true }) }, [qTrim, setParams])

  const rows = useMemo(() => {
    let r = (data?.items ?? []).map((it) => ({ it, d: loc.coords ? haversineKm(loc.coords, [it.latitude, it.longitude]) : null }))
    if (radius && loc.coords) r = r.filter((x) => x.d != null && x.d <= radius)
    return r.sort((a, b) => (a.d != null && b.d != null ? a.d - b.d : 0))
  }, [data, loc.coords, radius])
  const items = useMemo(() => rows.map((r) => r.it), [rows])

  const placeHits = useMemo(() => {
    const s = qTrim.toLowerCase()
    return s.length < 2 ? [] : localities.filter((l) => l.name.toLowerCase().includes(s)).slice(0, 4)
  }, [qTrim, localities])

  const focus = useCallback((it: PublicItem) => {
    setSelected(it.id); setFly({ center: [it.latitude, it.longitude], zoom: 16, nonce: Date.now() }); setPopup({ id: it.id, nonce: Date.now() })
    if (window.innerWidth < 1024) setCollapsed(true)
  }, [])

  const nearbyOn = radius > 0
  const setRadiusAndLocate = async (v: number) => { setRadius(v); if (v > 0 && !loc.coords) await loc.request() }

  return (
    <div ref={shell} className="relative h-dvh w-full bg-ink-900">
      <MapView items={items} selectedId={selected} onSelect={setSelected} flyTo={fly} openPopupId={popup} loading={loading && !data}
        isFullscreen={fs.active} onToggleFullscreen={fs.toggle} nearbyRadiusKm={nearbyOn && loc.coords ? radius : undefined} />

      {/* search / results panel */}
      <section aria-label="Search and results"
        className={cn('glass-strong absolute z-[600] flex flex-col overflow-hidden', 'inset-x-2 bottom-2 lg:inset-x-auto lg:bottom-3 lg:left-3 lg:top-20 lg:w-[390px]', collapsed ? 'max-h-[88px]' : 'max-h-[58dvh] lg:max-h-none')}>
        <div className="space-y-3 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-base font-semibold text-white">{t('map.title')}</h1>
            <div className="flex items-center gap-1.5">
              <Link to="/report-lost" className={buttonClass('lost', 'sm')}><Plus className="h-3.5 w-3.5" />{t('common.lost')}</Link>
              <Link to="/report-found" className={buttonClass('found', 'sm')}><Plus className="h-3.5 w-3.5" />{t('common.found')}</Link>
              <button type="button" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand panel' : 'Collapse panel'} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 lg:hidden">{collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
            </div>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Item, locality or landmark…" aria-label="Search the map" className="field h-10 pl-9 pr-9" />
            {q && <button onClick={() => setQ('')} aria-label="Clear" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-white"><X className="h-4 w-4" /></button>}
          </div>
          {placeHits.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Go to place">
              {placeHits.map((l) => <button key={l.id} onClick={() => { setFly({ center: [l.lat, l.lng], zoom: 15, nonce: Date.now() }); setCollapsed(false) }}
                className="inline-flex items-center gap-1 rounded-full border border-brand-400/30 bg-brand-500/15 px-2.5 py-1 text-xs text-brand-200 hover:bg-brand-500/25"><MapPin className="h-3 w-3" />Go to {l.name}</button>)}
            </div>)}
        </div>

        {!collapsed && (
          <>
            <div className="space-y-3 border-t border-white/10 px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Segmented value={type} onChange={setType} options={[{ value: 'all', label: t('common.all') }, { value: 'lost', label: t('common.lost') }, { value: 'found', label: t('common.found') }]} />
                <Select aria-label="Nearby radius" value={String(radius)} onChange={(e) => void setRadiusAndLocate(Number(e.target.value))} className="h-9 w-auto py-0 text-xs">
                  <option value="0">Anywhere</option><option value="1">Within 1 km</option><option value="3">Within 3 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option></Select>
              </div>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Category filter">
                <MiniChip active={!category} onClick={() => setCategory(null)}>{t('common.all')}</MiniChip>
                {categories.map((c) => <MiniChip key={c.slug} active={category === c.slug} onClick={() => setCategory(category === c.slug ? null : c.slug)}><CategoryIcon icon={c.icon} className="h-3.5 w-3.5" />{categoryLabel(c.slug)}</MiniChip>)}
              </div>
              {nearbyOn && !loc.coords && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                  {loc.status === 'requesting' ? <Spinner label="Waiting for permission…" /> : <>
                    <p>{LOCATION_MESSAGES[loc.status] || 'Allow location access to see what was reported near you. Your position stays on your device.'}</p>
                    <Button size="sm" variant="glass" className="mt-2" onClick={() => void loc.request()}><Crosshair className="h-3.5 w-3.5" />Allow location</Button></>}
                </div>)}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 px-3.5 py-2 text-xs text-slate-400" aria-live="polite">
              <span>{loading ? 'Loading…' : `${items.length} report${items.length === 1 ? '' : 's'} on the map`}</span>
              {data && data.count > 500 && <Badge tone="amber">showing newest 500</Badge>}
            </div>
            <ul className="min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto">
              {error && <li className="p-4 text-sm text-lost-300">{error} <button className="underline" onClick={reload}>Retry</button></li>}
              {!error && !loading && items.length === 0 && <li className="p-6 text-center text-sm text-slate-400">No reports match. Try another locality, or widen the filters.</li>}
              {rows.map(({ it, d }) => (
                <li key={it.id}>
                  <button onClick={() => focus(it)} className={cn('flex w-full gap-3 px-3.5 py-3 text-left transition hover:bg-white/[0.05]', selected === it.id && 'bg-brand-500/10')}>
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-ink-800"><ItemThumb item={it} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><span className={cn('h-2 w-2 shrink-0 rounded-full', it.item_type === 'lost' ? 'bg-lost-500' : 'bg-found-500')} /><p className="truncate text-sm font-medium text-white">{it.title}</p></div>
                      <p className="mt-0.5 truncate text-xs text-slate-400">{it.locality}{it.landmark ? ` · ${it.landmark}` : ''}</p>
                      <p className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500"><span>{timeAgo(it.created_at)}</span>{d != null && <span className="inline-flex items-center gap-0.5 text-brand-300"><Navigation className="h-3 w-3" />{formatDistance(d)}</span>}</p>
                    </div>
                  </button>
                </li>))}
            </ul>
          </>)}
      </section>
      <p className="sr-only">Map centred on {city.name}</p>
    </div>
  )
}

const MiniChip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={active}
    className={cn('inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition', active ? 'border-brand-400/60 bg-brand-500/25 text-white' : 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-white')}>{children}</button>
)
