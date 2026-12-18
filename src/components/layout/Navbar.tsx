import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { LayoutDashboard, LogOut, Map as MapIcon, Menu, PackageSearch, Plus, Search, Shield, Sparkles, User, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { Logo } from '@/components/Logo'
import { Button, buttonClass } from '@/components/ui'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationBell } from './NotificationBell'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { cn } from '@/lib/utils'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-xl px-3.5 py-2 text-sm font-medium transition', isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white')

export function Navbar({ overlay }: { overlay?: boolean }) {
  const { user, profile, isAdmin, signOut } = useAuth()
  const { t } = useI18n()
  const nav = useNavigate()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setOpen(false); setMenu(false) }, [loc.pathname])
  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [])

  const initials = (profile?.full_name || user?.email || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()

  return (
    <header className={cn('z-50 w-full', overlay ? 'absolute inset-x-0 top-0 p-3' : 'sticky top-0 p-3')}>
      <div className="glass-strong mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:px-4">
        <Logo className="mr-2" />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <NavLink to="/explore" className={linkClass}>{t('nav.explore')}</NavLink>
          <NavLink to="/map" className={linkClass}>{t('nav.map')}</NavLink>
          {user && <NavLink to="/matches" className={linkClass}>{t('nav.matches')}</NavLink>}
          {user && <NavLink to="/dashboard" className={linkClass}>{t('nav.dashboard')}</NavLink>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden sm:block"><LanguageSwitcher /></div>
          {user ? (
            <>
              <Link to="/report-lost" className={buttonClass('lost', 'sm', 'hidden lg:inline-flex')}><Plus className="h-4 w-4" />{t('nav.reportLost')}</Link>
              <Link to="/report-found" className={buttonClass('found', 'sm', 'hidden lg:inline-flex')}><Plus className="h-4 w-4" />{t('nav.reportFound')}</Link>
              <NotificationBell />
              <div className="relative" ref={menuRef}>
                <button onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu"
                  className="grid h-9 w-9 place-items-center overflow-hidden rounded-xl border border-white/15 bg-brand-gradient text-xs font-bold text-white">
                  {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : initials}
                </button>
                <AnimatePresence>
                  {menu && (
                    <motion.div role="menu" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                      className="glass-strong absolute right-0 top-12 w-60 p-2">
                      <div className="border-b border-white/10 px-3 pb-2.5 pt-1.5">
                        <p className="truncate text-sm font-medium text-white">{profile?.full_name || 'Your account'}</p>
                        <p className="truncate text-xs text-slate-400">{user.email}</p>
                      </div>
                      <MenuLink to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />}>{t('nav.dashboard')}</MenuLink>
                      <MenuLink to="/profile" icon={<User className="h-4 w-4" />}>{t('nav.profile')}</MenuLink>
                      {isAdmin && <MenuLink to="/admin" icon={<Shield className="h-4 w-4" />}>{t('nav.admin')}</MenuLink>}
                      <button role="menuitem" onClick={async () => { await signOut(); nav('/') }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" />{t('nav.logout')}</button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <>
              <Link to="/login" className={buttonClass('ghost', 'sm', 'hidden sm:inline-flex')}>{t('nav.login')}</Link>
              <Link to="/signup" className={buttonClass('primary', 'sm')}>{t('nav.signup')}</Link>
            </>
          )}
          <Button variant="glass" size="icon" className="h-9 w-9 md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}</Button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="glass-strong mx-auto mt-2 max-w-7xl space-y-1 p-3 md:hidden">
            <MobileLink to="/explore" icon={<Search className="h-4 w-4" />}>{t('nav.explore')}</MobileLink>
            <MobileLink to="/map" icon={<MapIcon className="h-4 w-4" />}>{t('nav.map')}</MobileLink>
            {user ? (
              <>
                <MobileLink to="/matches" icon={<Sparkles className="h-4 w-4" />}>{t('nav.matches')}</MobileLink>
                <MobileLink to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />}>{t('nav.dashboard')}</MobileLink>
                <MobileLink to="/claims" icon={<PackageSearch className="h-4 w-4" />}>{t('nav.claims')}</MobileLink>
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Link to="/report-lost" className={buttonClass('lost', 'md')}>{t('nav.reportLost')}</Link>
                  <Link to="/report-found" className={buttonClass('found', 'md')}>{t('nav.reportFound')}</Link>
                </div>
              </>
            ) : <Link to="/login" className={buttonClass('glass', 'md', 'w-full')}>{t('nav.login')}</Link>}
            <div className="pt-2 sm:hidden"><LanguageSwitcher /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

const MenuLink = ({ to, icon, children }: { to: string; icon: React.ReactNode; children: React.ReactNode }) => (
  <Link to={to} role="menuitem" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white">{icon}{children}</Link>
)
const MobileLink = ({ to, icon, children }: { to: string; icon: React.ReactNode; children: React.ReactNode }) => (
  <NavLink to={to} className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium', isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/[0.06]')}>{icon}{children}</NavLink>
)
