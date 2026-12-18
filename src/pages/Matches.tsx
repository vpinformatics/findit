import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Cpu, EyeOff, Info, MapPin, RefreshCw, Sparkles, TriangleAlert, Wand2 } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Badge, Button, buttonClass, EmptyState, ErrorState, GlassCard, Modal, ScoreRing, Segmented, Skeleton } from '@/components/ui'
import { ClaimModal } from '@/components/items/ClaimModal'
import { CategoryIcon } from '@/components/CategoryIcon'
import { getPublicItem } from '@/api/items'
import { fetchMyMatches, isActiveMatch, rescoreWithAI, setMatchStatus } from '@/api/matches'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { cn, formatDate, formatDistance, pct, timeAgo } from '@/lib/utils'
import type { MatchRow, PublicItem } from '@/types/db'

export default function Matches() {
  const { t } = useI18n()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const { data, loading, error, reload } = useAsync(fetchMyMatches, [])
  useLiveRefresh(reload, { table: 'ai_matches', pollMs: 30_000 })
  const [tab, setTab] = useState<'owner' | 'finder' | 'dismissed'>('owner')
  const [open, setOpen] = useState<MatchRow | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const all = data ?? []
  const lists = useMemo(() => ({
    owner: all.filter((m) => m.my_role === 'owner' && isActiveMatch(m)),
    finder: all.filter((m) => m.my_role === 'finder' && isActiveMatch(m)),
    dismissed: all.filter((m) => m.status === 'dismissed'),
  }), [all])

  useEffect(() => {      // deep link from a notification
    const id = sp.get('m'); if (!id || !data) return
    const m = data.find((x) => x.id === id)
    if (m) { setTab(m.status === 'dismissed' ? 'dismissed' : m.my_role); setOpen(m) }
  }, [sp, data])
  useEffect(() => { if (data && lists.owner.length === 0 && lists.finder.length > 0) setTab('finder') }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const openMatch = async (m: MatchRow) => {
    setOpen(m)
    if (m.status === 'suggested') { await setMatchStatus(m.id, 'viewed').catch(() => undefined); void reload() }
  }
  const dismiss = async (m: MatchRow, undo = false) => {
    setBusy(m.id)
    try { await setMatchStatus(m.id, undo ? 'suggested' : 'dismissed'); toast.info(undo ? 'Match restored' : 'Match dismissed'); setOpen(null); await reload() }
    catch (e) { toast.error('Could not update', errorMessage(e)) } finally { setBusy(null) }
  }
  const rescore = async (m: MatchRow) => {
    setBusy(m.id)
    try {
      const r = await rescoreWithAI([m.id])
      if (!r.configured) toast.info('AI scoring is not configured', 'This match uses the built-in fallback estimate (category, text, place and date).')
      else { toast.success(r.updated ? 'Re-scored with Gemini' : 'AI could not re-score this match'); await reload() }
    } catch (e) { toast.error('AI unavailable', errorMessage(e)) } finally { setBusy(null) }
  }

  const list = lists[tab]
  return (
    <AppShell title={t('matches.title')} subtitle="Reports that may describe the same item. Always verify ownership before a handover.">
      <GlassCard className="mb-6 flex gap-3 border-amber-400/20 bg-amber-500/[0.06] p-4 text-xs leading-relaxed text-amber-100/90">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Percentages are <b>similarity estimates</b>, not the probability that an item is yours. FindIt never declares two items identical – a person must verify. Matches marked <b>Fallback</b> use category, text, place and date only; <b>AI-analysed</b> matches also compare photos with Gemini.</p>
      </GlassCard>

      <Segmented value={tab} onChange={setTab} className="mb-6" options={[
        { value: 'owner', label: `For my lost items${lists.owner.length ? ` (${lists.owner.length})` : ''}` },
        { value: 'finder', label: `For items I found${lists.finder.length ? ` (${lists.finder.length})` : ''}` },
        { value: 'dismissed', label: 'Dismissed' }]} />

      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? (
        <div className="space-y-4">{[0, 1].map((i) => <Skeleton key={i} className="h-56" />)}</div>
      ) : list.length === 0 ? (
        <EmptyState icon={<Sparkles className="h-7 w-7" />} title={tab === 'dismissed' ? 'Nothing dismissed' : 'No potential matches yet'}
          action={tab !== 'dismissed' && <div className="flex flex-wrap justify-center gap-2"><Link to="/report-lost" className={buttonClass('lost')}>Report lost</Link><Link to="/report-found" className={buttonClass('found')}>Report found</Link></div>}>
          {tab === 'dismissed' ? 'Matches you dismiss are kept here so you can restore them.' : 'Every new report is compared with existing ones. We’ll notify you the moment something looks similar – you don’t need to keep checking.'}</EmptyState>
      ) : (
        <div className="space-y-5">{list.map((m) => <MatchCard key={m.id} m={m} busy={busy === m.id} onOpen={() => void openMatch(m)} onDismiss={() => dismiss(m, m.status === 'dismissed')} onRescore={() => rescore(m)} />)}</div>
      )}
      <MatchModal m={open} onClose={() => { setOpen(null); if (sp.get('m')) { const n = new URLSearchParams(sp); n.delete('m'); setSp(n, { replace: true }) } }} onDismiss={dismiss} onRescore={rescore} busy={!!busy} />
    </AppShell>
  )
}

function Photo({ url, label, tone, category }: { url?: string; label: string; tone: 'lost' | 'found'; category: string }) {
  const { getCategory } = useCatalog()
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-ink-800">
      {url ? <img src={url} alt={label} loading="lazy" className="h-full w-full object-cover" /> : <div className={cn('grid h-full place-items-center bg-gradient-to-br to-ink-850', tone === 'lost' ? 'from-lost-500/20' : 'from-found-500/20')}><CategoryIcon icon={getCategory(category)?.icon} className="h-9 w-9 text-white/30" /></div>}
      <span className={cn('absolute left-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white', tone === 'lost' ? 'bg-lost-500/90' : 'bg-found-600/90')}>{label}</span>
    </div>
  )
}

function EngineBadge({ engine }: { engine: MatchRow['engine'] }) {
  return engine === 'gemini'
    ? <Badge tone="violet"><Sparkles className="h-3 w-3" />AI-analysed</Badge>
    : <Badge tone="amber" title="Computed from category, text, place and date – no photo comparison"><Cpu className="h-3 w-3" />Fallback estimate</Badge>
}

function MatchCard({ m, busy, onOpen, onDismiss, onRescore }: { m: MatchRow; busy: boolean; onOpen: () => void; onDismiss: () => void; onRescore: () => void }) {
  const { categoryLabel } = useCatalog()
  return (
    <GlassCard hover className="p-4 sm:p-5">
      <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
        <div><Photo url={m.lost_images[0]} label="Lost" tone="lost" category={m.lost_category} /><p className="mt-2 truncate text-sm font-medium text-white">{m.lost_title}</p><p className="text-xs text-slate-400">{m.lost_locality} · {formatDate(m.lost_date)}</p></div>
        <div className="flex flex-col items-center gap-2"><ScoreRing value={m.total_score} size={72} engine={m.engine} /><EngineBadge engine={m.engine} /></div>
        <div><Photo url={m.found_images[0]} label="Found" tone="found" category={m.found_category} /><p className="mt-2 truncate text-sm font-medium text-white">{m.found_title}</p><p className="text-xs text-slate-400">{m.found_locality} · {formatDate(m.found_date)}</p></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Badge>{categoryLabel(m.lost_category)}</Badge>
        {m.matching_features.slice(0, 4).map((f) => <Badge key={f} tone="found"><Check className="h-3 w-3" />{f}</Badge>)}
        {m.differences.slice(0, 2).map((f) => <Badge key={f} tone="amber"><TriangleAlert className="h-3 w-3" />{f}</Badge>)}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-white/10 pt-3 text-xs text-slate-400">
        {m.distance_km != null && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-brand-400" />{formatDistance(Number(m.distance_km))} apart</span>}
        {m.date_diff_days != null && <span>{m.date_diff_days === 0 ? 'Same day' : `${Math.abs(m.date_diff_days)} day${Math.abs(m.date_diff_days) === 1 ? '' : 's'} ${m.date_diff_days > 0 ? 'after loss' : 'before loss'}`}</span>}
        <span>Found {timeAgo(m.created_at)}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {m.engine === 'fallback' && m.status !== 'dismissed' && <Button size="sm" variant="ghost" loading={busy} onClick={onRescore}><Wand2 className="h-3.5 w-3.5" />Re-score with AI</Button>}
          <Button size="sm" variant="ghost" loading={busy} onClick={onDismiss}>{m.status === 'dismissed' ? <><RefreshCw className="h-3.5 w-3.5" />Restore</> : <><EyeOff className="h-3.5 w-3.5" />Dismiss</>}</Button>
          <Button size="sm" onClick={onOpen}>View details<ArrowRight className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
    </GlassCard>
  )
}

function Bar({ label, weight, value }: { label: string; weight: string; value: number | null }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="text-slate-300">{label} <span className="text-slate-500">· weight {weight}</span></span><span className="font-medium text-white">{value == null ? 'n/a' : pct(value)}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-brand-gradient transition-all duration-700" style={{ width: `${(value ?? 0) * 100}%` }} /></div>
    </div>
  )
}

function MatchModal({ m, onClose, onDismiss, onRescore, busy }: { m: MatchRow | null; onClose: () => void; onDismiss: (m: MatchRow) => void; onRescore: (m: MatchRow) => void; busy: boolean }) {
  const toast = useToast()
  const [claimItem, setClaimItem] = useState<PublicItem | null>(null)
  const [loadingClaim, setLoadingClaim] = useState(false)
  if (!m) return null
  const owner = m.my_role === 'owner'
  const startClaim = async () => {
    setLoadingClaim(true)
    try {
      const it = await getPublicItem(owner ? m.found_item_id : m.lost_item_id)
      if (!it) toast.error('That report is no longer available'); else setClaimItem(it)
    } catch (e) { toast.error('Could not open the report', errorMessage(e)) } finally { setLoadingClaim(false) }
  }
  return (
    <>
      <Modal open onClose={onClose} title="Potential match" wide footer={<>
        <Button variant="ghost" loading={busy} onClick={() => onDismiss(m)}><EyeOff className="h-4 w-4" />Not a match</Button>
        <Link to={`/item/${owner ? m.found_item_id : m.lost_item_id}`} className={buttonClass('glass')}>View {owner ? 'found' : 'lost'} report</Link>
        {['claimed', 'confirmed'].includes(m.status) ? <Link to="/claims" className={buttonClass('primary')}>Open claim</Link>
          : <Button loading={loadingClaim} onClick={startClaim}>{owner ? 'This looks like mine – claim' : 'Tell the owner I have it'}</Button>}</>}>
        <div className="mb-5 flex items-center gap-4"><ScoreRing value={m.total_score} size={84} engine={m.engine} /><div><EngineBadge engine={m.engine} /><p className="mt-2 text-sm text-slate-300">{m.explanation ?? 'Similarity estimate based on the details below. A human must verify before any handover.'}</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2"><Photo url={m.lost_images[0]} label="Lost" tone="lost" category={m.lost_category} /><Photo url={m.found_images[0]} label="Found" tone="found" category={m.found_category} /></div>
        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><p className="font-medium text-white">{m.lost_title}</p><p className="text-xs text-slate-400">{m.lost_code} · {m.lost_locality} · {formatDate(m.lost_date)}</p></div>
          <div><p className="font-medium text-white">{m.found_title}</p><p className="text-xs text-slate-400">{m.found_code} · {m.found_locality} · {formatDate(m.found_date)}</p></div>
        </div>
        <h3 className="mb-3 mt-6 text-sm font-semibold">Score breakdown</h3>
        <div className="space-y-3"><Bar label="Image similarity" weight="40%" value={m.image_score} /><Bar label="Description similarity" weight="30%" value={m.description_score} /><Bar label="Location proximity" weight="20%" value={m.location_score} /><Bar label="Date proximity" weight="10%" value={m.date_score} /></div>
        {m.image_score == null && <p className="mt-2 text-xs text-slate-500">No image score: photo comparison is only available for AI-analysed matches, so the other weights were re-normalised.</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-semibold text-found-300">What matches</h3><ul className="space-y-1.5 text-sm text-slate-300">{m.matching_features.length ? m.matching_features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-found-400" />{f}</li>) : <li className="text-slate-500">—</li>}</ul></div>
          <div><h3 className="mb-2 text-sm font-semibold text-amber-300">What differs / is unknown</h3><ul className="space-y-1.5 text-sm text-slate-300">{m.differences.length ? m.differences.map((f) => <li key={f} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />{f}</li>) : <li className="text-slate-500">Nothing notable.</li>}</ul></div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs text-slate-400">
          <span>{m.distance_km != null && `${formatDistance(Number(m.distance_km))} apart`}{m.date_diff_days != null && ` · ${m.date_diff_days === 0 ? 'same day' : `${Math.abs(m.date_diff_days)} days ${m.date_diff_days > 0 ? 'after' : 'before'}`}`}</span>
          {m.engine === 'fallback' && <Button size="sm" variant="glass" loading={busy} onClick={() => onRescore(m)}><Wand2 className="h-3.5 w-3.5" />Re-score with AI</Button>}
        </div>
      </Modal>
      {claimItem && <ClaimModal item={claimItem} open onClose={() => setClaimItem(null)} matchId={m.id} />}
    </>
  )
}
