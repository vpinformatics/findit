import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Ban, Check, CheckCircle2, ClipboardCheck, Eye, HandHelping, Lock, Mail, MapPin, PackageCheck, Phone, ShieldAlert, ThumbsDown, ThumbsUp, XCircle } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Badge, Button, buttonClass, ConfirmDialog, EmptyState, ErrorState, GlassCard, Input, Modal, Segmented, Skeleton, Textarea } from '@/components/ui'
import { ChatPanel } from '@/components/items/ChatPanel'
import { cancelClaim, claimContact, confirmRecovery, fetchMyClaims, markHandedOver, respondToClaim, setHandover } from '@/api/claims'
import { getOwnerItem } from '@/api/items'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { cn, formatDate, timeAgo } from '@/lib/utils'
import type { Claim, ClaimStatus } from '@/types/db'

const TONE: Record<ClaimStatus, 'amber' | 'found' | 'lost' | 'neutral' | 'brand'> = { pending: 'amber', approved: 'brand', recovered: 'found', rejected: 'lost', cancelled: 'neutral' }
const LABEL: Record<ClaimStatus, string> = { pending: 'Claim pending', approved: 'Verified – arrange handover', recovered: 'Recovered', rejected: 'Rejected', cancelled: 'Cancelled' }

export default function Claims() {
  const { t } = useI18n()
  const { user } = useAuth()
  const [sp, setSp] = useSearchParams()
  const { data, loading, error, reload } = useAsync(fetchMyClaims, [])
  useLiveRefresh(reload, { table: 'claims', pollMs: 20_000 })
  const [tab, setTab] = useState<'received' | 'sent'>('received')
  const selectedId = sp.get('c')

  const { received, sent } = useMemo(() => ({
    received: (data ?? []).filter((c) => c.item_owner_id === user?.id), sent: (data ?? []).filter((c) => c.claimant_id === user?.id),
  }), [data, user?.id])
  useEffect(() => { const c = data?.find((x) => x.id === selectedId); if (c) setTab(c.item_owner_id === user?.id ? 'received' : 'sent') }, [selectedId, data, user?.id])
  useEffect(() => { if (data && !selectedId && received.length === 0 && sent.length > 0) setTab('sent') }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = tab === 'received' ? received : sent
  const selected = data?.find((c) => c.id === selectedId) ?? null
  const select = (id: string | null) => { const n = new URLSearchParams(sp); if (id) n.set('c', id); else n.delete('c'); setSp(n, { replace: true }) }

  return (
    <AppShell title={t('claims.title')} subtitle="Verify ownership, arrange a safe handover and track recovery.">
      <Segmented value={tab} onChange={(v) => { setTab(v); select(null) }} className="mb-5" options={[
        { value: 'received', label: `Claims on my reports${received.length ? ` (${received.length})` : ''}` }, { value: 'sent', label: `Claims I made${sent.length ? ` (${sent.length})` : ''}` }]} />
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <Skeleton className="h-64" /> : list.length === 0 ? (
        <EmptyState icon={<PackageCheck className="h-7 w-7" />} title={tab === 'received' ? 'No claims on your reports yet' : 'You haven’t made any claims'}
          action={<Link to={tab === 'received' ? '/dashboard' : '/matches'} className={buttonClass('glass')}>{tab === 'received' ? 'Go to dashboard' : 'Review matches'}</Link>}>
          {tab === 'received' ? 'When someone claims an item you reported, you’ll review their private answers here.' : 'Find an item on the map or in your matches and press “This is mine” to start a verified claim.'}</EmptyState>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
          <ul className="space-y-2.5 xl:max-h-[calc(100dvh-14rem)] xl:overflow-y-auto xl:pr-1">
            {list.map((c) => (
              <li key={c.id}><button onClick={() => select(c.id)} className={cn('glass glass-hover w-full p-3.5 text-left', selectedId === c.id && 'border-brand-400/60 shadow-glow')}>
                <div className="flex items-start justify-between gap-2"><p className="line-clamp-1 text-sm font-medium text-white">{c.item_title ?? 'Item'}</p><Badge tone={TONE[c.status]}>{c.status}</Badge></div>
                <p className="mt-1 text-xs text-slate-400">{tab === 'received' ? `From ${c.claimant_name}` : `To ${c.owner_name}`} · {timeAgo(c.created_at)}</p></button></li>))}
          </ul>
          {selected ? <ClaimDetail key={selected.id} claim={selected} reload={reload} /> : <GlassCard className="grid min-h-[220px] place-items-center p-8 text-center text-sm text-slate-400">Select a claim to review it.</GlassCard>}
        </div>)}
    </AppShell>
  )
}

function Stepper({ c }: { c: Claim }) {
  const steps = [{ k: 'Claim sent', done: true }, { k: 'Verified', done: ['approved', 'recovered'].includes(c.status) }, { k: 'Handed over', done: !!c.handed_over_at || c.status === 'recovered' }, { k: 'Recovered', done: c.status === 'recovered' }]
  if (c.status === 'rejected' || c.status === 'cancelled') return <div className={cn('flex items-center gap-2 rounded-xl border px-4 py-3 text-sm', c.status === 'rejected' ? 'border-lost-400/30 bg-lost-500/10 text-lost-200' : 'border-white/10 bg-white/[0.04] text-slate-300')}><XCircle className="h-5 w-5" />This claim was {c.status}.</div>
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Claim progress">
      {steps.map((s, i) => (
        <li key={s.k} className="text-center"><div className={cn('mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full border text-xs font-bold', s.done ? 'border-found-400 bg-found-500/20 text-found-300' : 'border-white/15 text-slate-500')}>{s.done ? <Check className="h-4 w-4" /> : i + 1}</div><span className={cn('text-[11px]', s.done ? 'text-white' : 'text-slate-500')}>{s.k}</span></li>))}
    </ol>
  )
}

function ClaimDetail({ claim: c, reload }: { claim: Claim; reload: () => Promise<void> }) {
  const { user } = useAuth(); const toast = useToast()
  const iOwn = c.item_owner_id === user?.id
  // On a *found* report the item owner is the finder and the claimant is the rightful owner; on a *lost* report it's the reverse.
  const iAmFinder = c.item_type === 'found' ? iOwn : !iOwn
  const iAmRightfulOwner = !iAmFinder
  const other = iOwn ? c.claimant_name : c.owner_name
  const [busy, setBusy] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false); const [note, setNote] = useState('')
  const [approveOpen, setApproveOpen] = useState(false)
  const [recoverOpen, setRecoverOpen] = useState(false)
  const [contact, setContact] = useState<Awaited<ReturnType<typeof claimContact>> | null>(null)
  const [plan, setPlan] = useState({ place: c.handover_place ?? '', time: c.handover_time ? c.handover_time.slice(0, 16) : '', note: c.handover_note ?? '' })
  const [planOpen, setPlanOpen] = useState(false)
  const priv = useAsync(() => (iOwn ? getOwnerItem(c.item_type, c.item_id) : Promise.resolve(null)), [c.id], { enabled: iOwn })

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); toast.success(ok); await reload() } catch (e) { toast.error('Action failed', errorMessage(e)) } finally { setBusy(false) }
  }
  const answers = Object.entries(c.private_verification_answers ?? {})
  const live = c.status === 'pending' || c.status === 'approved'

  return (
    <GlassCard className="space-y-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Badge tone={TONE[c.status]}>{LABEL[c.status]}</Badge><h2 className="mt-2 text-xl font-semibold">{c.item_title}</h2>
          <p className="mt-0.5 text-sm text-slate-400">{iOwn ? <>Claim by <b className="text-slate-200">{c.claimant_name}</b></> : <>Your claim to <b className="text-slate-200">{c.owner_name}</b></>} · {formatDate(c.created_at)}</p></div>
        <Link to={`/item/${c.item_id}`} className={buttonClass('glass', 'sm')}><Eye className="h-4 w-4" />View report</Link>
      </div>
      <Stepper c={c} />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{iOwn ? 'Their message' : 'Your message'}</h3><p className="whitespace-pre-line text-sm text-slate-200">{c.claim_message}</p>
          {c.owner_response && <><h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Response</h3><p className="text-sm text-slate-200">{c.owner_response}</p></>}
        </div>
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-300"><Lock className="h-3.5 w-3.5" />Private verification answers</h3>
          {answers.length ? <dl className="space-y-2 text-sm">{answers.map(([q, a]) => <div key={q}><dt className="text-xs text-slate-400">{q}</dt><dd className="whitespace-pre-line text-white">{a}</dd></div>)}</dl> : <p className="text-sm text-slate-400">No answers provided.</p>}
          {iOwn && priv.data?.private_notes && <div className="mt-3 border-t border-amber-400/20 pt-3"><p className="text-xs text-slate-400">Your private details to compare against</p><p className="text-sm text-amber-100">{priv.data.private_notes}</p></div>}
          {iOwn && <p className="mt-3 text-[11px] text-slate-500">Visible only to you and the claimant. Never approve if the answers are vague or wrong.</p>}
        </div>
      </div>

      {/* owner decision */}
      {iOwn && c.status === 'pending' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-400/25 bg-brand-500/10 p-4">
          <ClipboardCheck className="h-5 w-5 text-brand-300" /><p className="flex-1 text-sm text-slate-200">Do the answers prove ownership?</p>
          <Button variant="danger" onClick={() => setRejectOpen(true)}><ThumbsDown className="h-4 w-4" />Reject</Button>
          <Button variant="found" onClick={() => setApproveOpen(true)}><ThumbsUp className="h-4 w-4" />Approve</Button>
        </div>)}
      {!iOwn && c.status === 'pending' && <p className="rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm text-slate-300">Waiting for {c.owner_name} to review your answers. You’ll get a notification.</p>}

      {/* handover */}
      {(c.status === 'approved' || c.status === 'recovered') && (
        <div className="space-y-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><HandHelping className="h-5 w-5 text-brand-300" />Safe handover</h3>
            {c.status === 'approved' && <Button size="sm" variant="glass" onClick={() => setPlanOpen(true)}>{c.handover_place ? 'Update plan' : 'Plan handover'}</Button>}</div>
          {c.handover_place ? <div className="flex gap-3 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" /><div><p className="text-white">{c.handover_place}</p><p className="text-xs text-slate-400">{c.handover_time ? new Date(c.handover_time).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Time to be agreed'}{c.handover_note ? ` · ${c.handover_note}` : ''}</p></div></div> : <p className="text-sm text-slate-400">No meeting place proposed yet.</p>}
          <ul className="grid gap-1.5 text-xs text-slate-400 sm:grid-cols-2"><li>• Meet in a busy public place (cafe, mall, police station).</li><li>• Bring a friend and meet in daylight if possible.</li><li>• Check the item before confirming.</li><li>• Never pay or transfer money in advance.</li></ul>
          {c.status === 'approved' && (
            <div className="flex flex-wrap gap-2">
              {iAmFinder && !c.handed_over_at && <Button variant="glass" loading={busy} onClick={() => run(() => markHandedOver(c.id), 'Marked as handed over')}><PackageCheck className="h-4 w-4" />I have handed it over</Button>}
              {iAmFinder && c.handed_over_at && <Badge tone="found"><CheckCircle2 className="h-3 w-3" />Handed over {timeAgo(c.handed_over_at)}</Badge>}
              {iAmRightfulOwner && <Button variant="found" onClick={() => setRecoverOpen(true)}><CheckCircle2 className="h-4 w-4" />I got my item back</Button>}
              <Button variant="ghost" onClick={async () => { try { setContact(await claimContact(c.id)) } catch (e) { toast.error('Not available', errorMessage(e)) } }}><Phone className="h-4 w-4" />Contact details</Button>
            </div>)}
          {contact && (
            <div className="rounded-lg border border-white/10 bg-ink-950/40 p-3 text-sm">
              {contact.allowed ? <><p className="text-slate-300">{contact.name} chose to share:</p>{contact.phone && <p className="mt-1 flex items-center gap-2 text-white"><Phone className="h-4 w-4 text-brand-400" />{contact.phone}</p>}{contact.email && <p className="mt-1 flex items-center gap-2 text-white"><Mail className="h-4 w-4 text-brand-400" />{contact.email}</p>}{!contact.phone && !contact.email && <p className="text-slate-400">They have not added that contact detail to their profile – please use the chat.</p>}</> : <p className="text-slate-400">{contact.reason ?? 'Please use the in-app chat.'}</p>}
            </div>)}
          {c.status === 'recovered' && <div className="flex items-center gap-2 rounded-lg border border-found-400/30 bg-found-500/10 p-3 text-sm text-found-200"><CheckCircle2 className="h-5 w-5" />Recovered {c.recovered_at ? formatDate(c.recovered_at) : ''} – thank you for using FindIt!</div>}
        </div>)}

      {c.status !== 'rejected' && c.status !== 'cancelled' && user && <ChatPanel claimId={c.id} userId={user.id} otherName={other ?? 'the other person'} reference={c.id.slice(0, 8).toUpperCase()} disabled={!live && c.status !== 'recovered'} />}

      {!iOwn && live && <div className="flex justify-end"><Button variant="ghost" size="sm" loading={busy} onClick={() => run(() => cancelClaim(c.id), 'Claim withdrawn')}><Ban className="h-4 w-4" />Withdraw claim</Button></div>}

      <ConfirmDialog open={approveOpen} title="Approve this claim?" confirmLabel="Approve & continue" loading={busy} onClose={() => setApproveOpen(false)}
        message={<>Approving tells {c.claimant_name} that their answers were convincing and opens handover planning. Any other pending claims on this item will be declined.</>}
        onConfirm={async () => { await run(() => respondToClaim(c.id, true), 'Claim approved'); setApproveOpen(false) }} />
      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject this claim" footer={<><Button variant="ghost" onClick={() => setRejectOpen(false)}>Cancel</Button><Button variant="danger" loading={busy} onClick={async () => { await run(() => respondToClaim(c.id, false, note), 'Claim rejected'); setRejectOpen(false) }}>Reject claim</Button></>}>
        <Textarea label="Reason (shared with the claimant)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. The answers don’t match the item" /></Modal>
      <ConfirmDialog open={recoverOpen} title="Confirm recovery" confirmLabel="Yes, I have my item" loading={busy} onClose={() => setRecoverOpen(false)}
        message="Only confirm once the item is physically back with you. This closes both reports and notifies the finder." onConfirm={async () => { await run(() => confirmRecovery(c.id), 'Recovery confirmed 🎉'); setRecoverOpen(false) }} />
      <Modal open={planOpen} onClose={() => setPlanOpen(false)} title="Plan the handover" footer={<><Button variant="ghost" onClick={() => setPlanOpen(false)}>Cancel</Button><Button loading={busy} onClick={async () => { if (!plan.place.trim()) { toast.error('Enter a meeting place'); return } await run(() => setHandover(c.id, plan.place, plan.time ? new Date(plan.time).toISOString() : null, plan.note), 'Handover plan shared'); setPlanOpen(false) }}>Share plan</Button></>}>
        <div className="space-y-4">
          <p className="flex gap-2 rounded-lg border border-amber-400/20 bg-amber-500/10 p-3 text-xs text-amber-100"><ShieldAlert className="h-4 w-4 shrink-0" />Choose a public, busy place. Don’t share your home address.</p>
          <Input label="Meeting place" value={plan.place} onChange={(e) => setPlan((p) => ({ ...p, place: e.target.value }))} placeholder="e.g. Vastrapur Lake main gate, CCTV area" maxLength={300} required />
          <Input label="Date & time" type="datetime-local" value={plan.time} onChange={(e) => setPlan((p) => ({ ...p, time: e.target.value }))} />
          <Textarea label="Note (optional)" value={plan.note} onChange={(e) => setPlan((p) => ({ ...p, note: e.target.value }))} maxLength={500} className="min-h-[70px]" placeholder="What will you be wearing?" />
        </div>
      </Modal>
    </GlassCard>
  )
}
