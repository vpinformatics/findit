import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, HandHelping, MapPin, MessageSquare, PartyPopper, ShieldCheck, ShieldX, Sparkles, Trash2, type LucideIcon } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Button, EmptyState, ErrorState, GlassCard, Skeleton } from '@/components/ui'
import { deleteNotification, fetchNotifications, markAllRead, markRead } from '@/api/notifications'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { cn, timeAgo } from '@/lib/utils'
import type { AppNotification, NotificationType } from '@/types/db'

const ICON: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  match: { icon: Sparkles, tone: 'text-violet-300 bg-violet-500/15' }, claim_new: { icon: HandHelping, tone: 'text-amber-300 bg-amber-500/15' },
  claim_approved: { icon: ShieldCheck, tone: 'text-found-300 bg-found-500/15' }, claim_rejected: { icon: ShieldX, tone: 'text-lost-300 bg-lost-500/15' },
  recovered: { icon: PartyPopper, tone: 'text-found-300 bg-found-500/15' }, message: { icon: MessageSquare, tone: 'text-brand-300 bg-brand-500/15' },
  nearby: { icon: MapPin, tone: 'text-brand-300 bg-brand-500/15' }, system: { icon: Bell, tone: 'text-slate-300 bg-white/10' },
}

export function notificationLink(n: AppNotification): string {
  if (n.related_claim_id) return `/claims?c=${n.related_claim_id}`
  if (n.related_match_id) return `/matches?m=${n.related_match_id}`
  if (n.related_item_id) return `/item/${n.related_item_id}`
  return '/dashboard'
}

export default function Notifications() {
  const { t } = useI18n()
  const { user } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const { data, loading, error, reload } = useAsync(() => fetchNotifications(100), [user?.id])
  useLiveRefresh(reload, { table: 'notifications', filter: user ? `user_id=eq.${user.id}` : undefined, pollMs: 15_000 })
  const unread = (data ?? []).filter((n) => !n.is_read).length

  const open = async (n: AppNotification) => { if (!n.is_read) await markRead([n.id]).catch(() => undefined); nav(notificationLink(n)) }
  const readAll = async () => { try { await markAllRead(); await reload() } catch (e) { toast.error('Could not update', errorMessage(e)) } }
  const remove = async (id: string) => { try { await deleteNotification(id); await reload() } catch (e) { toast.error('Could not delete', errorMessage(e)) } }

  return (
    <AppShell title={t('notif.title')} subtitle={unread ? `${unread} unread` : 'You’re all caught up'} actions={unread > 0 && <Button variant="glass" size="sm" onClick={readAll}><CheckCheck className="h-4 w-4" />Mark all read</Button>}>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        : (data ?? []).length === 0 ? <EmptyState icon={<Bell className="h-7 w-7" />} title="No notifications yet">We’ll tell you here when a potential match appears, a claim needs review or someone sends you a message.</EmptyState>
        : <ul className="space-y-2.5">{data!.map((n) => {
          const { icon: Icon, tone } = ICON[n.type] ?? ICON.system
          return (
            <li key={n.id}><GlassCard className={cn('flex items-start gap-3 p-4', !n.is_read && 'border-brand-400/40 bg-brand-500/[0.06]')}>
              <button onClick={() => open(n)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tone)}><Icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="font-medium text-white">{n.title}</span>{!n.is_read && <span className="h-2 w-2 rounded-full bg-brand-400" aria-label="unread" />}</span>
                  <span className="mt-0.5 block text-sm text-slate-300">{n.message}</span><span className="mt-1 block text-xs text-slate-500">{timeAgo(n.created_at)}</span></span>
              </button>
              <button onClick={() => remove(n.id)} aria-label="Delete notification" className="rounded-lg p-2 text-slate-500 hover:bg-white/10 hover:text-lost-300"><Trash2 className="h-4 w-4" /></button>
            </GlassCard></li>)
        })}</ul>}
    </AppShell>
  )
}
