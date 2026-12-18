import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCircle2, ChevronRight, Edit3, FilePlus2, MapPin, PackageSearch, Sparkles, Trash2 } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Badge, buttonClass, ConfirmDialog, EmptyState, ErrorState, GlassCard, ScoreRing, SectionHeader, Skeleton, Stat, StatusBadge, TypeBadge } from '@/components/ui'
import { ItemThumb } from '@/components/items/ItemCard'
import { deleteReport, listMyItems } from '@/api/items'
import { fetchMyMatches, isActiveMatch } from '@/api/matches'
import { fetchNotifications } from '@/api/notifications'
import { fetchMyClaims } from '@/api/claims'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { formatDate, timeAgo } from '@/lib/utils'
import type { OwnerItem } from '@/types/db'

export default function Dashboard() {
  const { t } = useI18n()
  const { user, profile } = useAuth()
  const toast = useToast()
  const items = useAsync(listMyItems, [user?.id])
  const matches = useAsync(fetchMyMatches, [user?.id])
  const notes = useAsync(() => fetchNotifications(5), [user?.id])
  const claims = useAsync(fetchMyClaims, [user?.id])
  const reloadAll = async () => { await Promise.all([items.reload(), matches.reload(), notes.reload(), claims.reload()]) }
  useLiveRefresh(reloadAll, { table: 'notifications', filter: user ? `user_id=eq.${user.id}` : undefined, pollMs: 30_000 })
  const [del, setDel] = useState<OwnerItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const mine = useMemo(() => (items.data ?? []).filter((i) => i.user_id === user?.id), [items.data, user?.id])
  const lost = mine.filter((i) => i.item_type === 'lost'), found = mine.filter((i) => i.item_type === 'found')
  const recovered = mine.filter((i) => i.status === 'recovered').length
  const live = (matches.data ?? []).filter(isActiveMatch)
  const pendingClaims = (claims.data ?? []).filter((c) => c.status === 'pending' && c.item_owner_id === user?.id).length

  const confirmDelete = async () => {
    if (!del) return
    setDeleting(true)
    try { await deleteReport(del.item_type, del.id, del.image_urls); toast.success('Report deleted'); setDel(null); await items.reload() }
    catch (e) { toast.error('Could not delete', errorMessage(e)) } finally { setDeleting(false) }
  }

  return (
    <AppShell title={`${t('dash.welcome')}${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`} subtitle="Everything about your reports, matches and claims in one place."
      actions={<div className="flex gap-2"><Link to="/report-lost" className={buttonClass('lost', 'sm')}><FilePlus2 className="h-4 w-4" />Lost</Link><Link to="/report-found" className={buttonClass('found', 'sm')}><FilePlus2 className="h-4 w-4" />Found</Link></div>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<PackageSearch className="h-5 w-5" />} label={t('dash.totalLost')} value={items.loading && !items.data ? '…' : lost.length} tone="lost" />
        <Stat icon={<MapPin className="h-5 w-5" />} label={t('dash.totalFound')} value={items.loading && !items.data ? '…' : found.length} tone="found" />
        <Stat icon={<Sparkles className="h-5 w-5" />} label={t('dash.matches')} value={matches.loading && !matches.data ? '…' : live.length} tone="violet" />
        <Stat icon={<CheckCircle2 className="h-5 w-5" />} label={t('dash.recovered')} value={items.loading && !items.data ? '…' : recovered} />
      </div>

      {pendingClaims > 0 && (
        <Link to="/claims" className="glass glass-hover mt-4 flex items-center gap-3 border-amber-400/30 bg-amber-500/[0.07] p-4 text-sm">
          <Bell className="h-5 w-5 text-amber-300" /><span className="flex-1 text-amber-100"><b>{pendingClaims}</b> claim{pendingClaims > 1 ? 's' : ''} waiting for your review</span><ChevronRight className="h-4 w-4 text-amber-300" />
        </Link>)}

      <div className="mt-8 grid gap-8 xl:grid-cols-[1.6fr_1fr]">
        <section>
          <SectionHeader title={t('dash.myReports')} />
          {items.error ? <ErrorState message={items.error} onRetry={items.reload} /> : items.loading && !items.data ? <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
            : mine.length === 0 ? <EmptyState icon={<PackageSearch className="h-7 w-7" />} title="No reports yet" action={<div className="flex gap-2"><Link to="/report-lost" className={buttonClass('lost')}>Report lost</Link><Link to="/report-found" className={buttonClass('found')}>Report found</Link></div>}>Lost something, or found something that isn’t yours? Create a report and FindIt starts matching straight away.</EmptyState>
            : <ul className="space-y-3">{mine.map((it) => (
              <li key={`${it.item_type}${it.id}`}><GlassCard className="flex gap-4 p-3 sm:p-4">
                <Link to={`/item/${it.id}`} className="h-20 w-20 shrink-0 overflow-hidden rounded-xl sm:h-24 sm:w-24"><ItemThumb item={it} /></Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5"><TypeBadge type={it.item_type} /><StatusBadge status={it.status} />{it.moderation_status !== 'approved' && <Badge tone="amber">{it.moderation_status}</Badge>}{it.is_demo && <Badge tone="amber">Demo</Badge>}</div>
                  <Link to={`/item/${it.id}`} className="mt-1 block truncate font-medium text-white hover:text-brand-300">{it.title}</Link>
                  <p className="text-xs text-slate-400">{it.report_code} · {it.locality} · {formatDate(it.event_date)}</p>
                  <div className="mt-2 flex gap-1.5">
                    <Link to={`/report-${it.item_type}?edit=${it.id}`} className={buttonClass('ghost', 'sm')}><Edit3 className="h-3.5 w-3.5" />Edit</Link>
                    <button onClick={() => setDel(it)} className={buttonClass('ghost', 'sm', 'text-lost-300 hover:text-lost-200')}><Trash2 className="h-3.5 w-3.5" />Delete</button>
                  </div>
                </div>
              </GlassCard></li>))}</ul>}
        </section>

        <div className="space-y-8">
          <section>
            <SectionHeader title={t('dash.latestMatches')} action={<Link to="/matches" className="text-xs text-brand-300 hover:underline">View all</Link>} />
            {matches.loading && !matches.data ? <Skeleton className="h-28" /> : live.length === 0 ? <GlassCard className="p-5 text-sm text-slate-400">No potential matches yet. We compare every new report automatically.</GlassCard>
              : <ul className="space-y-2.5">{live.slice(0, 3).map((m) => (
                <li key={m.id}><Link to={`/matches?m=${m.id}`} className="glass glass-hover flex items-center gap-3 p-3">
                  <ScoreRing value={m.total_score} size={52} engine={m.engine} />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{m.my_role === 'owner' ? m.lost_title : m.found_title}</p><p className="truncate text-xs text-slate-400">↔ {m.my_role === 'owner' ? m.found_title : m.lost_title}</p></div>
                  <ChevronRight className="h-4 w-4 text-slate-500" /></Link></li>))}</ul>}
          </section>
          <section>
            <SectionHeader title={t('dash.latestNotifications')} action={<Link to="/notifications" className="text-xs text-brand-300 hover:underline">View all</Link>} />
            {notes.loading && !notes.data ? <Skeleton className="h-28" /> : (notes.data ?? []).length === 0 ? <GlassCard className="p-5 text-sm text-slate-400">You’re all caught up.</GlassCard>
              : <ul className="space-y-2">{notes.data!.map((n) => (
                <li key={n.id} className="glass flex gap-3 p-3 text-sm"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.is_read ? 'bg-slate-600' : 'bg-brand-400'}`} /><div className="min-w-0"><p className="truncate font-medium text-white">{n.title}</p><p className="line-clamp-2 text-xs text-slate-400">{n.message}</p><p className="mt-0.5 text-[10px] text-slate-500">{timeAgo(n.created_at)}</p></div></li>))}</ul>}
          </section>
        </div>
      </div>
      <ConfirmDialog open={!!del} danger title="Delete this report?" confirmLabel="Delete report" loading={deleting} onClose={() => setDel(null)} onConfirm={confirmDelete}
        message={<>“{del?.title}” and its photos, matches and claims will be removed permanently. This can’t be undone.</>} />
    </AppShell>
  )
}
