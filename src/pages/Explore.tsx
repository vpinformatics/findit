import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Crosshair, Search, SlidersHorizontal, X } from 'lucide-react'
import { Button, buttonClass, EmptyState, ErrorState, Segmented, Select } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryIcon'
import { ItemCard, ItemCardSkeleton } from '@/components/items/ItemCard'
import { searchPublicItems, type ItemFilters } from '@/api/items'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { LOCATION_MESSAGES, useLocation } from '@/contexts/LocationContext'
import { cn, haversineKm } from '@/lib/utils'
import type { ItemType, PublicItem } from '@/types/db'

const PAGE = 24
type Sort = 'recent' | 'nearby'

export default function Explore() {
  const { t } = useI18n()
  const { categories, categoryLabel } = useCatalog()
  const loc = useLocation()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const type = (params.get('type') as 'all' | ItemType) || 'all'
  const category = params.get('category')
  const since = (params.get('since') as ItemFilters['since']) || 'all'
  const locality = params.get('locality') ?? ''
  const sort = (params.get('sort') as Sort) || 'recent'
  const radius = Number(params.get('radius') ?? 0)
  const qParam = params.get('q') ?? ''
  const [limit, setLimit] = useState(PAGE)
  const [showFilters, setShowFilters] = useState(false)
  const localityOptions = useLocalityOptions()

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k) }
    setParams(next, { replace: true }); setLimit(PAGE)
  }
  // nearby filtering/sorting needs a larger window because it is computed on the device
  const fetchLimit = sort === 'nearby' || radius ? 300 : limit
  const { data, loading, error, reload } = useAsync(
    () => searchPublicItems({ type, category, q: qParam, locality, since, limit: fetchLimit }),
    [type, category, qParam, locality, since, fetchLimit])
  useLiveRefresh(reload, { table: 'report_events', pollMs: 45_000 })
  useEffect(() => { setQ(qParam) }, [qParam])

  const rows = useMemo(() => {
    let items: { it: PublicItem; d: number | null }[] = (data?.items ?? []).map((it) => ({ it, d: loc.coords ? haversineKm(loc.coords, [it.latitude, it.longitude]) : null }))
    if (radius && loc.coords) items = items.filter((r) => r.d != null && r.d <= radius)
    if (sort === 'nearby' && loc.coords) items.sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9))
    return items
  }, [data, loc.coords, radius, sort])

  const needLocation = (sort === 'nearby' || radius > 0) && !loc.coords
  const submit = (e: FormEvent) => { e.preventDefault(); update({ q: q.trim() || null }) }
  const activeFilters = [type !== 'all', !!category, since !== 'all', !!locality, radius > 0].filter(Boolean).length
  const shown = sort === 'nearby' || radius ? rows : rows.slice(0, limit)

  const clear = () => { setQ(''); setParams({}, { replace: true }); setLimit(PAGE) }

  return (
    <div className="container-page py-8">
      <div className="mb-6"><h1 className="text-3xl font-semibold">{t('explore.title')}</h1><p className="mt-1 text-sm text-slate-400">Search real reports by item, category, locality, landmark or description.</p></div>

      <form onSubmit={submit} role="search" className="glass-strong mb-4 flex items-center gap-2 p-2 pl-4">
        <Search className="h-5 w-5 shrink-0 text-brand-400" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search – “black wallet”, “Vastrapur”, “LST-AB12CD34”…" aria-label="Search reports"
          className="h-11 min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none" />
        {q && <button type="button" onClick={() => { setQ(''); update({ q: null }) }} aria-label="Clear search" className="rounded-lg p-1.5 text-slate-500 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>}
        <Button type="submit">{t('common.search')}</Button>
        <Button type="button" variant="glass" className="lg:hidden" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}><SlidersHorizontal className="h-4 w-4" />{activeFilters > 0 && <span className="rounded-full bg-brand-500 px-1.5 text-[10px] text-white">{activeFilters}</span>}</Button>
      </form>

      <div className={cn('glass mb-6 space-y-4 p-4', !showFilters && 'hidden lg:block')}>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented value={type} onChange={(v) => update({ type: v === 'all' ? null : v })} options={[{ value: 'all', label: t('common.all') }, { value: 'lost', label: t('common.lost') }, { value: 'found', label: t('common.found') }]} />
          <Select aria-label="Posted" value={since} onChange={(e) => update({ since: e.target.value === 'all' ? null : e.target.value })} className="h-10 w-auto py-0">
            <option value="all">Any time</option><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option></Select>
          <Select aria-label="Locality" value={locality} onChange={(e) => update({ locality: e.target.value || null })} className="h-10 w-auto py-0">
            <option value="">Any locality</option>{localityOptions.map((n) => <option key={n}>{n}</option>)}</Select>
          <Select aria-label="Sort" value={sort} onChange={(e) => { update({ sort: e.target.value === 'recent' ? null : e.target.value }); if (e.target.value === 'nearby') void loc.request() }} className="h-10 w-auto py-0">
            <option value="recent">{t('common.recent')}</option><option value="nearby">{t('common.nearby')} (needs location)</option></Select>
          <Select aria-label="Distance" value={String(radius)} onChange={(e) => { update({ radius: e.target.value === '0' ? null : e.target.value }); if (e.target.value !== '0') void loc.request() }} className="h-10 w-auto py-0">
            <option value="0">Any distance</option><option value="1">Within 1 km</option><option value="3">Within 3 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option></Select>
          {activeFilters > 0 && <Button variant="ghost" size="sm" onClick={clear}><X className="h-3.5 w-3.5" />Clear filters</Button>}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Category filter">
          <Chip active={!category} onClick={() => update({ category: null })}>{t('common.all')}</Chip>
          {categories.map((c) => <Chip key={c.slug} active={category === c.slug} onClick={() => update({ category: category === c.slug ? null : c.slug })}><CategoryIcon icon={c.icon} className="h-3.5 w-3.5" />{categoryLabel(c.slug)}</Chip>)}
        </div>
      </div>

      {needLocation && (
        <div className="glass mb-6 flex flex-wrap items-center justify-between gap-3 border-amber-400/25 p-4 text-sm">
          <p className="text-slate-300">{loc.status === 'denied' || loc.status === 'unavailable' || loc.status === 'timeout' ? LOCATION_MESSAGES[loc.status] : 'Share your location to sort and filter by distance. It stays on your device.'}</p>
          <Button variant="glass" size="sm" loading={loc.status === 'requesting'} onClick={() => void loc.request()}><Crosshair className="h-4 w-4" />{t('common.locate')}</Button>
        </div>)}

      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <ItemCardSkeleton key={i} />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={<Search className="h-6 w-6" />} title="No reports match your search"
          action={<div className="flex flex-wrap justify-center gap-2">{activeFilters > 0 || qParam ? <Button variant="glass" onClick={clear}>Reset search</Button> : null}<Link to="/report-lost" className={buttonClass('lost')}>Report lost</Link><Link to="/report-found" className={buttonClass('found')}>Report found</Link></div>}>
          Try fewer words or a different locality. If you lost something, report it – we’ll notify you the moment a potential match appears.</EmptyState>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate-400" aria-live="polite">{sort === 'nearby' || radius ? rows.length : data?.count ?? 0} report{(sort === 'nearby' || radius ? rows.length : data?.count) === 1 ? '' : 's'}{loading && ' · updating…'}</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{shown.map(({ it, d }) => <ItemCard key={it.id} item={it} distanceKm={d} />)}</div>
          {!(sort === 'nearby' || radius) && (data?.count ?? 0) > limit && <div className="mt-8 text-center"><Button variant="glass" size="lg" loading={loading} onClick={() => setLimit((l) => l + PAGE)}>Load more</Button></div>}
        </>)}
    </div>
  )
}

function useLocalityOptions() { const { localities } = useCatalog(); return useMemo(() => localities.filter((l) => l.kind === 'locality').map((l) => l.name), [localities]) }

const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={active}
    className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition', active ? 'border-brand-400/60 bg-brand-500/20 text-white' : 'border-white/10 bg-white/[0.04] text-slate-400 hover:border-white/25 hover:text-white')}>{children}</button>
)
