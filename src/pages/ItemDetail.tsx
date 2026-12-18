import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Building2, CalendarDays, Check, Coins, Copy, Edit3, Flag, Hand, HelpCircle, Lock, MapPin, Navigation, PartyPopper, QrCode, RefreshCw, Route as RouteIcon, ShieldCheck, Sparkles, Trash2, User } from 'lucide-react'
import { Badge, Button, buttonClass, ConfirmDialog, EmptyState, ErrorState, GlassCard, PageLoader, ScoreRing, StatusBadge, TypeBadge } from '@/components/ui'
import { MapView } from '@/components/map/MapView'
import { ClaimModal } from '@/components/items/ClaimModal'
import { FlagModal } from '@/components/items/FlagModal'
import { QrModal } from '@/components/items/QrModal'
import { CategoryIcon } from '@/components/CategoryIcon'
import { deleteReport, getOwnerItem, getPublicItem, setReportClosed } from '@/api/items'
import { fetchMyMatches, rematchItem } from '@/api/matches'
import { fetchMyClaims } from '@/api/claims'
import { osmDirectionsUrl, walkingRoute, type Route } from '@/api/geo'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/contexts/AuthContext'
import { useCatalog } from '@/contexts/CatalogContext'
import { LOCATION_MESSAGES, useLocation } from '@/contexts/LocationContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { formatDate, formatDistance, formatINR, formatTime, haversineKm, timeAgo } from '@/lib/utils'
import type { ItemType, OwnerItem, PublicItem } from '@/types/db'

const CUSTODY_LABEL = { with_finder: 'With the finder', with_security: 'Deposited with security', with_institution: 'Deposited with an institution', with_authority: 'Handed to an authority' }

async function loadItem(id: string, hint: ItemType | null): Promise<{ pub: PublicItem | null; own: OwnerItem | null }> {
  const pub = await getPublicItem(id)
  const kinds: ItemType[] = hint ? [hint, hint === 'lost' ? 'found' : 'lost'] : ['lost', 'found']
  let own: OwnerItem | null = null
  for (const k of kinds) { own = await getOwnerItem(k, id).catch(() => null); if (own) break }   // RLS: only returns the caller's own rows
  return { pub, own }
}

export default function ItemDetail() {
  const { id = '' } = useParams()
  const [sp] = useSearchParams()
  const { user } = useAuth(); const toast = useToast(); const nav = useNavigate()
  const { categoryLabel, getCategory } = useCatalog()
  const loc = useLocation()
  const { data, loading, error, reload } = useAsync(() => loadItem(id, (sp.get('type') as ItemType) || null), [id, user?.id])
  const [img, setImg] = useState(0)
  const [claimOpen, setClaimOpen] = useState(false); const [flagOpen, setFlagOpen] = useState(false); const [qrOpen, setQrOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false); const [busy, setBusy] = useState(false)
  const [route, setRoute] = useState<Route | null>(null); const [routing, setRouting] = useState(false)
  const [copied, setCopied] = useState(false)

  const pub = data?.pub ?? null, own = data?.own ?? null
  const item = (own ?? pub) as (OwnerItem | PublicItem) | null
  const mine = !!own
  const kind = item?.item_type
  const isMine = mine

  const matches = useAsync(fetchMyMatches, [id, user?.id], { enabled: mine })
  const claims = useAsync(fetchMyClaims, [id, user?.id], { enabled: !!user })
  const myMatches = (matches.data ?? []).filter((m) => m.lost_item_id === id || m.found_item_id === id)
  const itemClaims = (claims.data ?? []).filter((c) => c.item_id === id)
  const myClaim = itemClaims.find((c) => c.claimant_id === user?.id && ['pending', 'approved'].includes(c.status))

  const center = useMemo<[number, number] | null>(() => (item ? [item.latitude, item.longitude] : null), [item])
  const distance = loc.coords && center ? haversineKm(loc.coords, center) : null
  const mapItems = useMemo(() => (pub ? [pub] : own ? [{ ...(own as unknown as PublicItem), reporter_name: 'You', is_mine: true }] : []), [pub, own])

  if (loading && !data) return <PageLoader />
  if (error) return <div className="container-page py-12"><ErrorState message={error} onRetry={reload} /></div>
  if (!item || !kind || !center) return (
    <div className="container-page py-16"><EmptyState icon={<AlertTriangle className="h-7 w-7" />} title="Report not found"
      action={<Link to="/explore" className={buttonClass('glass')}>Browse reports</Link>}>This report may have been recovered, closed or removed – or the link is incorrect.</EmptyState></div>)

  const images = item.image_urls ?? []
  const reward = (item as OwnerItem).reward_amount ?? null
  const url = `${window.location.origin}/item/${item.id}?type=${kind}`
  const hidden = own && own.moderation_status !== 'approved'
  const closed = item.status === 'closed' || item.status === 'recovered'

  const getDirections = async () => {
    const c = loc.coords ?? (await loc.request())
    if (!c) return
    setRouting(true)
    const r = await walkingRoute(c, center)
    setRouting(false)
    if (r) setRoute(r)
    else window.open(osmDirectionsUrl(center, c), '_blank', 'noopener,noreferrer')
  }

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); toast.success(ok); await reload() } catch (e) { toast.error('Action failed', errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div className="container-page py-6 sm:py-8">
      <button onClick={() => nav(-1)} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" />Back</button>

      {sp.get('created') && (
        <GlassCard className="mb-6 flex flex-wrap items-center gap-4 border-found-400/30 bg-found-500/10 p-5">
          <PartyPopper className="h-8 w-8 text-found-400" />
          <div className="min-w-0 flex-1"><p className="font-semibold text-white">Report submitted – ID <span className="font-mono">{item.report_code}</span></p>
            <p className="text-sm text-slate-300">{myMatches.length ? `We found ${myMatches.length} potential match${myMatches.length > 1 ? 'es' : ''}. ` : 'We’ll notify you as soon as a potential match appears. '}Print a QR poster to share it around.</p></div>
          {myMatches.length > 0 && <Link to="/matches" className={buttonClass('primary', 'sm')}><Sparkles className="h-4 w-4" />View matches</Link>}
          <Button variant="glass" size="sm" onClick={() => setQrOpen(true)}><QrCode className="h-4 w-4" />QR poster</Button>
        </GlassCard>)}
      {hidden && <div role="alert" className="mb-6 rounded-xl border border-lost-400/30 bg-lost-500/10 p-4 text-sm text-lost-200">This report is hidden from the public ({own!.moderation_status}). {own!.moderation_note && <>Moderator note: {own!.moderation_note}</>}</div>}
      {mine && closed && <div className="mb-6 rounded-xl border border-white/10 bg-white/[0.05] p-4 text-sm text-slate-300">This report is <b>{item.status}</b> and no longer appears in public search.</div>}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* ------------- left: gallery + description */}
        <div className="space-y-6">
          <GlassCard className="overflow-hidden">
            <div className="relative aspect-[4/3] bg-ink-800">
              {images.length ? <img src={images[img]} alt={`${item.title} – photo ${img + 1}`} className="h-full w-full object-contain" /> : (
                <div className={`grid h-full place-items-center bg-gradient-to-br ${kind === 'lost' ? 'from-lost-500/20' : 'from-found-500/20'} to-ink-850`}><div className="text-center text-slate-500"><CategoryIcon icon={getCategory(item.category)?.icon} className="mx-auto h-16 w-16 opacity-50" /><p className="mt-2 text-sm">No photo provided</p></div></div>)}
              <div className="absolute left-4 top-4 flex gap-2"><TypeBadge type={kind} />{item.is_demo && <Badge tone="amber">Demo record</Badge>}</div>
            </div>
            {images.length > 1 && <div className="flex gap-2 overflow-x-auto p-3">{images.map((u, i) => <button key={u} onClick={() => setImg(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === img} className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${i === img ? 'border-brand-400' : 'border-transparent opacity-70 hover:opacity-100'}`}><img src={u} alt="" className="h-full w-full object-cover" loading="lazy" /></button>)}</div>}
          </GlassCard>

          <GlassCard className="p-6">
            <h2 className="mb-3 text-lg font-semibold">Description</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{item.description}</p>
            {(item.ai_attributes?.features?.length ?? 0) > 0 && (
              <div className="mt-5"><p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Sparkles className="h-3.5 w-3.5 text-violet-400" />AI-noticed features</p>
                <div className="flex flex-wrap gap-1.5">{item.ai_attributes!.features!.map((f) => <Badge key={f} tone="violet">{f}</Badge>)}</div></div>)}
            {item.verification_question && (
              <div className="mt-5 flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm"><HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-300" /><div><p className="font-medium text-white">Verification question</p><p className="text-slate-400">{item.verification_question}</p><p className="mt-1 text-xs text-slate-500">Answers are private and reviewed by the reporter.</p></div></div>)}
            {own?.private_notes && <div className="mt-5 flex gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-sm"><Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /><div><p className="font-medium text-amber-100">Your private details (only you see this)</p><p className="text-amber-100/80">{own.private_notes}</p></div></div>}
          </GlassCard>

          {/* owner: matches */}
          {mine && myMatches.length > 0 && (
            <GlassCard className="p-6">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Potential matches</h2><Link to="/matches" className="text-sm text-brand-300 hover:underline">All matches</Link></div>
              <ul className="space-y-3">{myMatches.map((m) => (
                <li key={m.id}><Link to={`/matches?m=${m.id}`} className="glass-hover flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <ScoreRing value={m.total_score} size={52} engine={m.engine} />
                  <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{kind === 'lost' ? m.found_title : m.lost_title}</p><p className="truncate text-xs text-slate-400">{kind === 'lost' ? m.found_locality : m.lost_locality} · {m.engine === 'gemini' ? 'AI-analysed' : 'Fallback estimate'}</p></div></Link></li>))}</ul>
            </GlassCard>)}
        </div>

        {/* ------------- right: facts + actions + map */}
        <div className="space-y-6">
          <GlassCard className="p-6">
            <div className="mb-3 flex flex-wrap items-center gap-2"><StatusBadge status={item.status} /><Badge>{categoryLabel(item.category)}</Badge>{item.colour && <Badge className="capitalize">{item.colour}</Badge>}{item.brand && <Badge>{item.brand}</Badge>}</div>
            <h1 className="text-2xl font-semibold leading-tight">{item.title}</h1>
            <button onClick={() => { void navigator.clipboard?.writeText(item.report_code); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-slate-300 hover:text-white" aria-label="Copy report ID">
              {item.report_code}{copied ? <Check className="h-3.5 w-3.5 text-found-400" /> : <Copy className="h-3.5 w-3.5" />}</button>
            <dl className="mt-5 space-y-3 text-sm">
              <Fact icon={<CalendarDays className="h-4 w-4" />} label={kind === 'lost' ? 'Date lost' : 'Date found'}>{formatDate(item.event_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}{item.event_time ? ` · about ${formatTime(item.event_time)}` : ''}</Fact>
              <Fact icon={<MapPin className="h-4 w-4" />} label="Place">{item.locality}{item.landmark ? ` · ${item.landmark}` : ''}</Fact>
              {kind === 'found' && item.custody_status && <Fact icon={<Building2 className="h-4 w-4" />} label="Current custody">{CUSTODY_LABEL[item.custody_status]}{item.custody_details ? ` – ${item.custody_details}` : ''}</Fact>}
              {reward ? <Fact icon={<Coins className="h-4 w-4" />} label="Reward offered">{formatINR(reward)}</Fact> : null}
              <Fact icon={<User className="h-4 w-4" />} label="Reported by">{mine ? 'You' : (item as PublicItem).reporter_name} · {timeAgo(item.created_at)}</Fact>
              {distance != null && <Fact icon={<Navigation className="h-4 w-4" />} label="Distance from you">{formatDistance(distance)} (approx.)</Fact>}
            </dl>

            <div className="mt-6 space-y-2.5">
              {mine ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Link to={`/report-${kind}?edit=${item.id}`} className={buttonClass('glass', 'md', 'w-full')}><Edit3 className="h-4 w-4" />Edit</Link>
                    <Button variant="glass" onClick={() => setQrOpen(true)}><QrCode className="h-4 w-4" />QR poster</Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Button variant="glass" loading={busy} onClick={() => act(async () => { const n = await rematchItem(kind, item.id); toast.info(n ? `${n} new potential match${n > 1 ? 'es' : ''}` : 'No new matches yet') }, 'Matching re-run')}><RefreshCw className="h-4 w-4" />Re-run matching</Button>
                    <Button variant="glass" loading={busy} disabled={item.status === 'recovered'} onClick={() => act(() => setReportClosed(kind, item.id, item.status !== 'closed'), item.status === 'closed' ? 'Report re-opened' : 'Report closed')}>{item.status === 'closed' ? 'Re-open' : 'Close report'}</Button>
                  </div>
                  <Button variant="danger" className="w-full" onClick={() => setDelOpen(true)}><Trash2 className="h-4 w-4" />Delete report</Button>
                  {itemClaims.length > 0 && <Link to="/claims" className={buttonClass('primary', 'md', 'w-full')}><Hand className="h-4 w-4" />{itemClaims.length} claim{itemClaims.length > 1 ? 's' : ''} to review</Link>}
                </>
              ) : !user ? (
                <Link to="/login" state={{ from: `/item/${item.id}` }} className={buttonClass('primary', 'lg', 'w-full')}>Log in to {kind === 'found' ? 'claim this item' : 'contact the owner'}</Link>
              ) : myClaim ? (
                <Link to={`/claims?c=${myClaim.id}`} className={buttonClass('primary', 'lg', 'w-full')}>Your claim is {myClaim.status} – open it</Link>
              ) : closed ? null : (
                <Button size="lg" variant={kind === 'found' ? 'found' : 'lost'} className="w-full" onClick={() => setClaimOpen(true)}><Hand className="h-5 w-5" />{kind === 'found' ? 'This is mine – claim it' : 'I found this item'}</Button>
              )}
              {!mine && user && <Button variant="ghost" size="sm" className="w-full text-slate-400" onClick={() => setFlagOpen(true)}><Flag className="h-4 w-4" />Report this listing</Button>}
            </div>
            <p className="mt-4 flex gap-2 text-xs leading-relaxed text-slate-500"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />Contact details stay private. Meet only in a public place and verify ownership before handing anything over.</p>
          </GlassCard>

          <GlassCard className="overflow-hidden p-0">
            <div className="h-72"><MapView items={mapItems} selectedId={item.id} flyTo={{ center, zoom: 15, nonce: 1 }} route={route?.coordinates ?? null} compact showHeatToggle={false} className="rounded-none" /></div>
            <div className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">{mine ? 'Exact point (visible only to you) – the public sees ≈300 m.' : 'Approximate location (≈300 m).'}</p>
                <Button size="sm" variant="glass" loading={routing} onClick={getDirections}><RouteIcon className="h-4 w-4" />Directions</Button>
              </div>
              {route && <p className="text-xs text-brand-300">Walking route: {formatDistance(route.distanceKm)} · about {Math.round(route.durationMin)} min</p>}
              {(loc.status === 'denied' || loc.status === 'unavailable' || loc.status === 'timeout') && <p className="text-xs text-amber-300">{LOCATION_MESSAGES[loc.status]}</p>}
            </div>
          </GlassCard>
        </div>
      </div>

      {pub && <ClaimModal item={pub} open={claimOpen} onClose={() => setClaimOpen(false)} />}
      <FlagModal open={flagOpen} onClose={() => setFlagOpen(false)} itemType={kind} itemId={item.id} />
      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} url={url} title={item.title} code={item.report_code} type={kind} />
      <ConfirmDialog open={delOpen} danger title="Delete this report?" confirmLabel="Delete permanently" loading={busy} onClose={() => setDelOpen(false)}
        message="This permanently removes the report, its photos and any matches. Active claims on it will also be removed." onConfirm={async () => {
          setBusy(true)
          try { await deleteReport(kind, item.id, item.image_urls); toast.success('Report deleted'); nav('/dashboard', { replace: true }) } catch (e) { toast.error('Could not delete', errorMessage(e)); setBusy(false) }
        }} />
    </div>
  )
}

const Fact = ({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) => (
  <div className="flex gap-3"><span className="mt-0.5 text-brand-400">{icon}</span><div><dt className="text-xs text-slate-500">{label}</dt><dd className="text-slate-200">{children}</dd></div></div>
)

