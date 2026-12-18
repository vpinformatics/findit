import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, EyeOff, Flag, Shield, ShieldOff, Trash2, Users } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, GlassCard, Input, Modal, Segmented, Select, Skeleton, Stat, Textarea } from '@/components/ui'
import { fetchAdminClaims, fetchAllReports, fetchFlagQueue, fetchUsers, moderateItem, resolveFlag, saveCategory, setUser, type AdminReport } from '@/api/admin'
import { fetchAdminOverview } from '@/api/stats'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/contexts/AuthContext'
import { useCatalog } from '@/contexts/CatalogContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { formatDate, timeAgo } from '@/lib/utils'
import type { Category, FlagRow, Profile } from '@/types/db'

type Tab = 'overview' | 'flags' | 'reports' | 'users' | 'claims' | 'categories'

export default function Admin() {
  const [tab, setTab] = useState<Tab>('overview')
  return (
    <AppShell title="Admin console" subtitle="Moderation, users and platform health. Every action is enforced in the database, not just in this UI.">
      <Segmented value={tab} onChange={setTab} className="mb-6 max-w-full overflow-x-auto" options={[
        { value: 'overview', label: 'Overview' }, { value: 'flags', label: 'Flagged' }, { value: 'reports', label: 'Reports' }, { value: 'users', label: 'Users' }, { value: 'claims', label: 'Claims' }, { value: 'categories', label: 'Categories' }]} />
      {tab === 'overview' && <Overview />}{tab === 'flags' && <Flags />}{tab === 'reports' && <Reports />}{tab === 'users' && <UsersTab />}{tab === 'claims' && <ClaimsTab />}{tab === 'categories' && <Categories />}
    </AppShell>
  )
}

function Overview() {
  const { data, error, loading, reload } = useAsync(fetchAdminOverview, [])
  const { categoryLabel } = useCatalog()
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading || !data) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
  const max = Math.max(1, ...data.by_category.map((c) => c.lost + c.found))
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Users className="h-5 w-5" />} label="Users" value={data.users} /><Stat icon={<Flag className="h-5 w-5" />} label="Open flags" value={data.open_flags} tone="lost" />
        <Stat icon={<Shield className="h-5 w-5" />} label="Lost reports" value={data.lost_reports} tone="lost" /><Stat icon={<Shield className="h-5 w-5" />} label="Found reports" value={data.found_reports} tone="found" />
        <Stat icon={<Shield className="h-5 w-5" />} label="AI matches" value={data.matches} tone="violet" /><Stat icon={<Shield className="h-5 w-5" />} label="Claims (pending)" value={`${data.claims_total} (${data.claims_pending})`} />
        <Stat icon={<Shield className="h-5 w-5" />} label="Recovered" value={data.recovered_items} tone="found" /><Stat icon={<Shield className="h-5 w-5" />} label="Recovery rate" value={`${Math.round(data.recovery_rate)}%`} tone="found" />
      </div>
      <GlassCard className="p-5">
        <h3 className="mb-4 font-semibold">Reports by category</h3>
        {data.by_category.length === 0 ? <p className="text-sm text-slate-400">No reports yet.</p> : (
          <ul className="space-y-3">{data.by_category.map((c) => (
            <li key={c.category}><div className="mb-1 flex justify-between text-xs text-slate-300"><span>{categoryLabel(c.category)}</span><span>{c.lost} lost · {c.found} found</span></div>
              <div className="flex h-2 overflow-hidden rounded-full bg-white/10"><div className="bg-lost-500" style={{ width: `${(c.lost / max) * 100}%` }} /><div className="bg-found-500" style={{ width: `${(c.found / max) * 100}%` }} /></div></li>))}</ul>)}
      </GlassCard>
    </div>
  )
}

function Flags() {
  const { data, error, loading, reload } = useAsync(fetchFlagQueue, [])
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const act = async (f: FlagRow, action: 'remove' | 'dismiss') => {
    setBusy(f.flag_id)
    try { await resolveFlag(f.flag_id, action); toast.success(action === 'remove' ? 'Report removed' : 'Flag dismissed'); await reload() } catch (e) { toast.error('Failed', errorMessage(e)) } finally { setBusy(null) }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading && !data) return <Skeleton className="h-40" />
  if (!data?.length) return <EmptyState icon={<Check className="h-7 w-7" />} title="Nothing to review">No open flags. Users can flag a report from its detail page.</EmptyState>
  return (
    <ul className="space-y-3">{data.map((f) => (
      <li key={f.flag_id}><GlassCard className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><div className="flex flex-wrap gap-1.5"><Badge tone={f.item_type === 'lost' ? 'lost' : 'found'}>{f.item_type}</Badge><Badge tone="amber">{f.flag_count} flag{f.flag_count > 1 ? 's' : ''}</Badge><Badge>{f.item_moderation}</Badge></div>
            <Link to={`/item/${f.item_id}`} className="mt-2 block font-medium text-white hover:text-brand-300">{f.item_title}</Link>
            <p className="line-clamp-2 text-sm text-slate-400">{f.item_description}</p>
            <p className="mt-2 text-sm text-amber-200">“{f.reason}”</p><p className="mt-1 text-xs text-slate-500">Reporter: {f.owner_name ?? 'unknown'} ({f.owner_recent_reports} reports in 30 days) · flagged {timeAgo(f.flagged_at)}</p></div>
          <div className="flex gap-2"><Button size="sm" variant="ghost" loading={busy === f.flag_id} onClick={() => act(f, 'dismiss')}>Dismiss</Button><Button size="sm" variant="danger" loading={busy === f.flag_id} onClick={() => act(f, 'remove')}><Trash2 className="h-3.5 w-3.5" />Remove</Button></div>
        </div></GlassCard></li>))}</ul>
  )
}

function Reports() {
  const { data, error, loading, reload } = useAsync(fetchAllReports, [])
  const toast = useToast()
  const [q, setQ] = useState('')
  const [target, setTarget] = useState<{ r: AdminReport; status: 'removed' | 'approved' } | null>(null)
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false)
  const rows = useMemo(() => (data ?? []).filter((r) => !q || `${r.title} ${r.report_code} ${r.locality}`.toLowerCase().includes(q.toLowerCase())), [data, q])
  const go = async () => {
    if (!target) return
    setBusy(true)
    try { await moderateItem(target.r.item_type, target.r.id, target.status, note); toast.success(target.status === 'removed' ? 'Report hidden from public' : 'Report restored'); setTarget(null); setNote(''); await reload() }
    catch (e) { toast.error('Failed', errorMessage(e)) } finally { setBusy(false) }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  return (
    <div className="space-y-4">
      <Input placeholder="Filter by title, code or locality…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter reports" />
      {loading && !data ? <Skeleton className="h-48" /> : (
        <GlassCard className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">Report</th><th className="p-3">Locality</th><th className="p-3">Status</th><th className="p-3">Moderation</th><th className="p-3" /></tr></thead>
            <tbody className="divide-y divide-white/5">{rows.map((r) => (
              <tr key={r.id}><td className="p-3"><Link to={`/item/${r.id}`} className="font-medium text-white hover:text-brand-300">{r.title}</Link><div className="text-xs text-slate-500">{r.report_code} · {r.item_type} · {formatDate(r.created_at)}{r.is_demo && ' · demo'}</div></td>
                <td className="p-3 text-slate-300">{r.locality}</td><td className="p-3"><Badge>{r.status}</Badge></td><td className="p-3"><Badge tone={r.moderation_status === 'approved' ? 'found' : 'lost'}>{r.moderation_status}</Badge></td>
                <td className="p-3 text-right">{r.moderation_status === 'removed' ? <Button size="sm" variant="ghost" onClick={() => setTarget({ r, status: 'approved' })}>Restore</Button> : <Button size="sm" variant="ghost" onClick={() => setTarget({ r, status: 'removed' })}><EyeOff className="h-3.5 w-3.5" />Hide</Button>}</td></tr>))}</tbody></table>
          {rows.length === 0 && <p className="p-6 text-center text-sm text-slate-400">No reports match.</p>}
        </GlassCard>)}
      <Modal open={!!target} onClose={() => setTarget(null)} title={target?.status === 'removed' ? 'Hide report' : 'Restore report'} footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button variant={target?.status === 'removed' ? 'danger' : 'found'} loading={busy} onClick={go}>Confirm</Button></>}>
        <p className="mb-3 text-sm text-slate-300">{target?.r.title}</p><Textarea label="Moderation note (internal)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Modal>
    </div>
  )
}

function UsersTab() {
  const { user } = useAuth(); const toast = useToast()
  const { data, error, loading, reload } = useAsync(fetchUsers, [])
  const [confirm, setConfirm] = useState<{ u: Profile; patch: { role?: 'user' | 'admin'; suspended?: boolean }; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!confirm) return
    setBusy(true)
    try { await setUser(confirm.u.id, confirm.patch); toast.success('User updated'); setConfirm(null); await reload() } catch (e) { toast.error('Failed', errorMessage(e)) } finally { setBusy(false) }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading && !data) return <Skeleton className="h-48" />
  return (
    <GlassCard className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Joined</th><th className="p-3" /></tr></thead>
        <tbody className="divide-y divide-white/5">{(data ?? []).map((u) => (
          <tr key={u.id}><td className="p-3"><div className="font-medium text-white">{u.full_name || '—'} {u.is_suspended && <Badge tone="lost">suspended</Badge>}</div><div className="text-xs text-slate-500">{u.email}</div></td>
            <td className="p-3"><Badge tone={u.role === 'admin' ? 'violet' : 'neutral'}>{u.role}</Badge></td><td className="p-3 text-slate-400">{formatDate(u.created_at)}</td>
            <td className="p-3 text-right">{u.id !== user?.id && <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setConfirm({ u, patch: { role: u.role === 'admin' ? 'user' : 'admin' }, text: u.role === 'admin' ? `Remove admin rights from ${u.full_name}?` : `Make ${u.full_name} an administrator? They will see private claim metadata and can moderate all reports.` })}>{u.role === 'admin' ? <ShieldOff className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}{u.role === 'admin' ? 'Demote' : 'Make admin'}</Button>
              <Button size="sm" variant={u.is_suspended ? 'glass' : 'danger'} onClick={() => setConfirm({ u, patch: { suspended: !u.is_suspended }, text: u.is_suspended ? `Reinstate ${u.full_name}?` : `Suspend ${u.full_name}? They will not be able to create reports, claims or messages.` })}>{u.is_suspended ? 'Reinstate' : 'Suspend'}</Button></div>}</td></tr>))}</tbody></table>
      <ConfirmDialog open={!!confirm} title="Confirm" message={confirm?.text} loading={busy} onClose={() => setConfirm(null)} onConfirm={go} />
    </GlassCard>
  )
}

function ClaimsTab() {
  const { data, error, loading, reload } = useAsync(fetchAdminClaims, [])
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading && !data) return <Skeleton className="h-40" />
  if (!data?.length) return <EmptyState title="No claims yet" />
  return (
    <>
      <p className="mb-3 text-xs text-slate-500">For privacy, administrators see claim metadata only – never the private verification answers.</p>
      <GlassCard className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">Item</th><th className="p-3">Claimant → owner</th><th className="p-3">Status</th><th className="p-3">Date</th></tr></thead>
        <tbody className="divide-y divide-white/5">{data.map((c) => <tr key={c.id}><td className="p-3 text-white">{c.item_title}</td><td className="p-3 text-slate-300">{c.claimant_name} → {c.owner_name}</td><td className="p-3"><Badge>{c.status}</Badge></td><td className="p-3 text-slate-400">{formatDate(c.created_at)}</td></tr>)}</tbody></table></GlassCard>
    </>
  )
}

function Categories() {
  const { categories, reload } = useCatalog()
  const toast = useToast()
  const [edit, setEdit] = useState<{ c: Partial<Category> & { slug: string }; isNew: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!edit) return
    if (!/^[a-z0-9_]{2,30}$/.test(edit.c.slug) || !edit.c.label?.trim()) { toast.error('Slug (a-z, 0-9, _) and label are required'); return }
    setBusy(true)
    try { await saveCategory(edit.c, edit.isNew); toast.success('Category saved. Reload the page to see it everywhere.'); setEdit(null); await reload() } catch (e) { toast.error('Failed', errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button size="sm" onClick={() => setEdit({ isNew: true, c: { slug: '', label: '', icon: 'package', sort_order: 100, is_active: true } })}>Add category</Button></div>
      <GlassCard className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="border-b border-white/10 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">Slug</th><th className="p-3">Label</th><th className="p-3">Icon</th><th className="p-3">Active</th><th className="p-3" /></tr></thead>
        <tbody className="divide-y divide-white/5">{categories.map((c) => <tr key={c.slug}><td className="p-3 font-mono text-xs text-slate-400">{c.slug}</td><td className="p-3 text-white">{c.label}</td><td className="p-3 text-slate-400">{c.icon}</td><td className="p-3">{c.is_active ? <Badge tone="found">active</Badge> : <Badge>hidden</Badge>}</td><td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => setEdit({ isNew: false, c })}>Edit</Button></td></tr>)}</tbody></table></GlassCard>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Add category' : 'Edit category'} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        {edit && <div className="space-y-3">
          <Input label="Slug" value={edit.c.slug} disabled={!edit.isNew} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, slug: e.target.value.toLowerCase() } })} />
          <Input label="Label (English)" value={edit.c.label ?? ''} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, label: e.target.value } })} />
          <div className="grid gap-3 sm:grid-cols-2"><Input label="Label (हिन्दी)" value={edit.c.label_hi ?? ''} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, label_hi: e.target.value } })} /><Input label="Label (ગુજરાતી)" value={edit.c.label_gu ?? ''} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, label_gu: e.target.value } })} /></div>
          <Input label="Lucide icon name" value={edit.c.icon ?? ''} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, icon: e.target.value } })} />
          <Select label="Visibility" value={edit.c.is_active ? '1' : '0'} onChange={(e) => setEdit({ ...edit, c: { ...edit.c, is_active: e.target.value === '1' } })}><option value="1">Active</option><option value="0">Hidden</option></Select>
        </div>}
      </Modal>
    </div>
  )
}
