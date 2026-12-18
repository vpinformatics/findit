import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { useI18n } from '@/contexts/I18nContext'

export function Footer() {
  const { t } = useI18n()
  return (
    <footer className="mt-24 border-t border-white/10 bg-ink-950/40 backdrop-blur-md">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">{t('footer.tagline')}</p>
        </div>
        <FooterCol title="Platform" links={[['/explore', t('nav.explore')], ['/map', t('nav.map')], ['/matches', t('nav.matches')]]} />
        <FooterCol title="Report" links={[['/report-lost', t('nav.reportLost')], ['/report-found', t('nav.reportFound')], ['/claims', t('nav.claims')]]} />
        <FooterCol title="Account" links={[['/login', t('nav.login')], ['/signup', t('nav.signup')], ['/dashboard', t('nav.dashboard')]]} />
      </div>
      <div className="border-t border-white/5 py-5">
        <p className="container-page text-xs leading-relaxed text-slate-500">{t('footer.disclaimer')} · Map data © OpenStreetMap contributors.</p>
      </div>
    </footer>
  )
}

const FooterCol = ({ title, links }: { title: string; links: [string, string][] }) => (
  <div>
    <h4 className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-500">{title}</h4>
    <ul className="space-y-2">{links.map(([to, label]) => <li key={to}><Link to={to} className="text-sm text-slate-300 transition hover:text-white">{label}</Link></li>)}</ul>
  </div>
)
