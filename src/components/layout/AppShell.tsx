import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Bell, LayoutDashboard, PackageCheck, Shield, Sparkles, User } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { cn } from '@/lib/utils'

/** Page frame for signed-in pages: glass sidebar on desktop, scrollable pill-bar on mobile. */
export function AppShell({ children, title, subtitle, actions }: { children: ReactNode; title: string; subtitle?: string; actions?: ReactNode }) {
  const { isAdmin } = useAuth()
  const { t } = useI18n()
  const links = [
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/matches', label: t('nav.matches'), icon: Sparkles },
    { to: '/claims', label: t('nav.claims'), icon: PackageCheck },
    { to: '/notifications', label: t('nav.notifications'), icon: Bell },
    { to: '/profile', label: t('nav.profile'), icon: User },
    ...(isAdmin ? [{ to: '/admin', label: t('nav.admin'), icon: Shield }] : []),
  ]
  return (
    <div className="container-page grid gap-6 py-6 lg:grid-cols-[230px_1fr] lg:py-8">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <nav aria-label="Account" className="glass flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-visible">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => cn('flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition',
              isActive ? 'bg-brand-500/20 text-white shadow-[inset_0_0_0_1px_rgba(95,148,255,0.35)]' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white')}>
              <Icon className="h-4 w-4" />{label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="min-w-0">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>{subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}</div>
          {actions}
        </div>
        {children}
      </main>
    </div>
  )
}
