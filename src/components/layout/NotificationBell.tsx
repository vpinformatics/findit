import { Bell } from 'lucide-react'
import { Link } from 'react-router-dom'
import { fetchUnreadCount } from '@/api/notifications'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'

export function NotificationBell() {
  const { user } = useAuth()
  const { t } = useI18n()
  const { data, reload } = useAsync(fetchUnreadCount, [user?.id], { enabled: !!user })
  useLiveRefresh(reload, { table: 'notifications', filter: user ? `user_id=eq.${user.id}` : undefined, enabled: !!user, pollMs: 20_000 })
  const n = data ?? 0
  return (
    <Link to="/notifications" aria-label={`${t('nav.notifications')}${n ? ` (${n} unread)` : ''}`}
      className="relative grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-300 backdrop-blur-md transition hover:bg-white/10 hover:text-white">
      <Bell className="h-4.5 w-4.5" />
      {n > 0 && <span className="absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-lost-500 px-1 text-[10px] font-bold leading-[18px] text-white shadow-glow-lost">{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}
