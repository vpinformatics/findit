import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, BadgeCheck, Camera, Map as MapIcon, PackageCheck, Search, ShieldCheck, Sparkles, Wand2 } from 'lucide-react'
import { Badge, Button, buttonClass, EmptyState, ErrorState, GlassCard, ScoreRing } from '@/components/ui'
import { ItemCard, ItemCardSkeleton } from '@/components/items/ItemCard'
import { searchPublicItems } from '@/api/items'
import { fetchPublicStats } from '@/api/stats'
import { useAsync } from '@/hooks/useAsync'
import { useI18n } from '@/contexts/I18nContext'
import { useAuth } from '@/contexts/AuthContext'

const fade = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.5, ease: 'easeOut' as const } }

export default function Landing() {
  const { t } = useI18n()
  const { user } = useAuth()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const recent = useAsync(() => searchPublicItems({ limit: 6 }), [])
  const stats = useAsync(fetchPublicStats, [])
  const submit = (e: FormEvent) => { e.preventDefault(); nav(`/explore${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`) }

  const STEPS = [
    { icon: Camera, t: t('how.1.t'), d: t('how.1.d') }, { icon: Sparkles, t: t('how.2.t'), d: t('how.2.d') },
    { icon: BadgeCheck, t: t('how.3.t'), d: t('how.3.d') }, { icon: PackageCheck, t: t('how.4.t'), d: t('how.4.d') },
  ]
  const s = stats.data
  const STATS = [
    { label: t('stats.lost'), v: s?.lost_reports }, { label: t('stats.found'), v: s?.found_reports }, { label: t('stats.recovered'), v: s?.recovered },
    { label: t('stats.matches'), v: s?.potential_matches }, { label: t('stats.localities'), v: s?.localities },
  ]

  return (
    <>
      {/* ------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden">
        <div className="container-page grid items-center gap-12 pb-16 pt-10 lg:grid-cols-[1.1fr_0.9fr] lg:pb-24 lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <Badge tone="brand" className="mb-5 px-3 py-1 text-xs"><Sparkles className="h-3.5 w-3.5" />{t('hero.badge')}</Badge>
            <h1 className="text-4xl font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">{t('hero.title1')}<br /><span className="gradient-text">{t('hero.title2')}</span></h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">{t('hero.sub')}</p>

            <form onSubmit={submit} role="search" className="glass-strong mt-8 flex max-w-xl items-center gap-2 p-2 pl-4">
              <Search className="h-5 w-5 shrink-0 text-brand-400" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('hero.search')} aria-label="Search lost and found items"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none sm:text-base" />
              <Button type="submit" size="md">{t('hero.searchBtn')}</Button>
            </form>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link to={user ? '/report-lost' : '/signup'} className={buttonClass('lost', 'lg')}>{t('hero.cta.lost')}</Link>
              <Link to={user ? '/report-found' : '/signup'} className={buttonClass('found', 'lg')}>{t('hero.cta.found')}</Link>
              <Link to="/map" className={buttonClass('glass', 'lg')}><MapIcon className="h-5 w-5" />{t('hero.cta.map')}</Link>
            </div>
          </motion.div>

          {/* decorative composition – an illustration of the matching flow, not live data */}
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.15 }} className="relative mx-auto hidden h-[440px] w-full max-w-md lg:block" aria-hidden>
            <div className="absolute -inset-6 rounded-[3rem] bg-brand-gradient opacity-20 blur-3xl" />
            <GlassCard strong className="absolute left-0 top-6 w-72 animate-float p-4">
              <div className="mb-3 flex items-center justify-between"><Badge tone="lost">LOST</Badge><span className="text-[11px] text-slate-500">Navrangpura</span></div>
              <div className="grid h-24 place-items-center rounded-xl bg-gradient-to-br from-lost-500/25 to-ink-800"><Search className="h-9 w-9 text-white/50" /></div>
              <p className="mt-3 text-sm font-semibold text-white">Black backpack</p><p className="text-xs text-slate-400">Red zipper pulls · laptop sleeve</p>
            </GlassCard>
            <GlassCard strong className="absolute bottom-10 right-0 w-72 animate-float p-4 [animation-delay:1.8s]">
              <div className="mb-3 flex items-center justify-between"><Badge tone="found">FOUND</Badge><span className="text-[11px] text-slate-500">Law Garden</span></div>
              <div className="grid h-24 place-items-center rounded-xl bg-gradient-to-br from-found-500/25 to-ink-800"><BadgeCheck className="h-9 w-9 text-white/50" /></div>
              <p className="mt-3 text-sm font-semibold text-white">Black backpack found</p><p className="text-xs text-slate-400">With finder · 1.0 km away</p>
            </GlassCard>
            <GlassCard strong className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 border-brand-400/40 p-3 shadow-glow">
              <ScoreRing value={0.86} size={58} />
              <div><p className="text-xs font-semibold text-white">Potential match</p><p className="text-[11px] text-slate-400">needs your verification</p></div>
            </GlassCard>
            <span className="absolute bottom-0 left-0 text-[10px] uppercase tracking-widest text-slate-600">Illustration</span>
          </motion.div>
        </div>
      </section>

      {/* ------------------------------------------------------------ recent */}
      <section className="container-page py-12">
        <motion.div {...fade} className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-2xl font-semibold sm:text-3xl">{t('recent.title')}</h2><p className="mt-1 text-sm text-slate-400">{t('recent.sub')}</p></div>
          <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-300 hover:text-white">{t('recent.all')}<ArrowRight className="h-4 w-4" /></Link>
        </motion.div>
        {recent.error ? <ErrorState message={recent.error} onRetry={recent.reload} /> : recent.loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <ItemCardSkeleton key={i} />)}</div>
        ) : recent.data && recent.data.items.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{recent.data.items.map((it) => <ItemCard key={it.id} item={it} />)}</div>
        ) : <EmptyState icon={<Search className="h-6 w-6" />} title={t('recent.empty')} action={<Link to={user ? '/report-lost' : '/signup'} className={buttonClass('primary')}>{t('hero.cta.lost')}</Link>} />}
      </section>

      {/* ------------------------------------------------------------ how it works */}
      <section className="container-page py-12">
        <motion.div {...fade} className="mx-auto mb-10 max-w-2xl text-center"><h2 className="text-2xl font-semibold sm:text-4xl">{t('how.title')}</h2><p className="mt-2 text-slate-400">{t('how.sub')}</p></motion.div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, t: title, d }, i) => (
            <motion.div key={title} {...fade} transition={{ ...fade.transition, delay: i * 0.08 }}>
              <GlassCard hover className="relative h-full p-6">
                <span className="absolute right-5 top-4 font-display text-4xl font-semibold text-white/[0.06]">0{i + 1}</span>
                <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><Icon className="h-5 w-5" /></div>
                <h3 className="text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">{d}</p>
              </GlassCard>
            </motion.div>))}
        </div>
      </section>

      {/* ------------------------------------------------------------ stats */}
      <section className="container-page py-12">
        <GlassCard strong className="overflow-hidden p-6 sm:p-10">
          <div className="mb-8 flex items-center justify-between gap-3"><h2 className="text-xl font-semibold sm:text-2xl">{t('stats.title')}</h2><Badge tone="found"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-found-400" />Live from the database</Badge></div>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
            {STATS.map(({ label, v }) => (
              <div key={label}><p className="font-display text-3xl font-semibold text-white sm:text-4xl">{stats.loading ? <span className="skeleton inline-block h-9 w-16" /> : v == null ? '—' : v.toLocaleString('en-IN')}</p><p className="mt-1 text-xs text-slate-400 sm:text-sm">{label}</p></div>))}
          </div>
        </GlassCard>
      </section>

      {/* ------------------------------------------------------------ privacy / features */}
      <section className="container-page py-12">
        <div className="grid gap-4 lg:grid-cols-3">
          <Feature icon={<Wand2 className="h-5 w-5" />} title="AI that does the boring part" body="Gemini vision reads your photo to suggest the category, colour and distinguishing marks. Matching compares photos, descriptions, distance and dates." />
          <Feature icon={<MapIcon className="h-5 w-5" />} title="A map made for Ahmedabad" body="From Navrangpura to Bopal – drop a pin, search a landmark, see what was reported near you, or view the density heatmap." />
          <Feature icon={<ShieldCheck className="h-5 w-5" />} title={t('privacy.title')} body={t('privacy.body')} />
        </div>
        <GlassCard className="mt-8 flex flex-col items-center gap-4 border-brand-400/25 p-8 text-center sm:p-12">
          <h2 className="max-w-xl text-2xl font-semibold sm:text-3xl">Found something? Lost something? Start in under two minutes.</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to={user ? '/report-lost' : '/signup'} className={buttonClass('lost', 'lg')}>{t('hero.cta.lost')}</Link>
            <Link to={user ? '/report-found' : '/signup'} className={buttonClass('found', 'lg')}>{t('hero.cta.found')}</Link>
          </div>
        </GlassCard>
      </section>
    </>
  )
}

const Feature = ({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) => (
  <motion.div {...fade}><GlassCard hover className="h-full p-6"><div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-violet-500/15 text-violet-400">{icon}</div><h3 className="text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p></GlassCard></motion.div>
)
