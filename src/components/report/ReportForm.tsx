import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Landmark, Mail, MessageSquare, Phone, Shield, ShieldCheck, UserCheck } from 'lucide-react'
import { Button, GlassCard, Input, Select, Textarea } from '@/components/ui'
import { CategoryIcon } from '@/components/CategoryIcon'
import { MapPicker, type LatLng } from '@/components/map/MapPicker'
import { PhotoUploader, type PhotoEntry } from './PhotoUploader'
import { AiSuggestions, type AiState } from './AiSuggestions'
import { analyzeImages } from '@/api/ai'
import { createReport, removeImages, updateReport, uploadImages, type ReportPayload } from '@/api/items'
import { fetchMyMatches, rescoreWithAI } from '@/api/matches'
import { useAuth } from '@/contexts/AuthContext'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { cn, todayISO } from '@/lib/utils'
import type { ContactPreference, CustodyStatus, ItemType, OwnerItem } from '@/types/db'

interface FormState {
  title: string; description: string; category: string; colour: string; brand: string
  date: string; time: string; locality: string; landmark: string; position: LatLng | null
  contact: ContactPreference; reward: string; custody: CustodyStatus; custodyDetails: string
  privateNotes: string; question: string
}
type Errors = Partial<Record<keyof FormState | 'photos', string>>

const CUSTODY: { value: CustodyStatus; label: string; hint: string; icon: typeof UserCheck }[] = [
  { value: 'with_finder', label: 'With me', hint: 'I am keeping it safe', icon: UserCheck },
  { value: 'with_security', label: 'With security', hint: 'Deposited with building / mall security', icon: Shield },
  { value: 'with_institution', label: 'With an institution', hint: 'School, office, café, station…', icon: Building2 },
  { value: 'with_authority', label: 'With an authority', hint: 'Handed to police / official', icon: Landmark },
]
const CONTACT: { value: ContactPreference; label: string; hint: string; icon: typeof MessageSquare }[] = [
  { value: 'in_app', label: 'In-app chat', hint: 'Recommended – nothing is shared', icon: MessageSquare },
  { value: 'phone', label: 'Phone', hint: 'Shared only after a claim is approved', icon: Phone },
  { value: 'email', label: 'E-mail', hint: 'Shared only after a claim is approved', icon: Mail },
]

function initialState(kind: ItemType, e?: OwnerItem): FormState {
  return {
    title: e?.title ?? '', description: e?.description ?? '', category: e?.category ?? '', colour: e?.colour ?? '', brand: e?.brand ?? '',
    date: e?.event_date ?? todayISO(), time: e?.event_time?.slice(0, 5) ?? '', locality: e?.locality ?? '', landmark: e?.landmark ?? '',
    position: e ? { lat: e.latitude, lng: e.longitude } : null, contact: e?.contact_preference ?? 'in_app',
    reward: e?.reward_amount ? String(e.reward_amount) : '', custody: e?.custody_status ?? 'with_finder', custodyDetails: e?.custody_details ?? '',
    privateNotes: e?.private_notes ?? '', question: e?.verification_question ?? '',
  }
}

export function validate(kind: ItemType, s: FormState): Errors {
  const e: Errors = {}
  if (s.title.trim().length < 3) e.title = 'Give the item a short name (at least 3 characters).'
  else if (s.title.trim().length > 120) e.title = 'Please keep the name under 120 characters.'
  if (!s.category) e.category = 'Choose the closest category.'
  if (s.description.trim().length < 10) e.description = 'Describe the item in at least 10 characters – colour, marks, contents, condition.'
  else if (s.description.length > 2000) e.description = 'Please keep the description under 2000 characters.'
  if (!s.date) e.date = `Enter the date it was ${kind}.`
  else if (s.date > todayISO()) e.date = 'The date cannot be in the future.'
  if (s.locality.trim().length < 2) e.locality = 'Enter or pick the locality.'
  if (!s.position) e.position = 'Pick the location on the map (tap the map or search a place).'
  if (kind === 'lost' && s.reward) {
    const n = Number(s.reward)
    if (!Number.isFinite(n) || n < 0) e.reward = 'Enter a valid amount in ₹.'
    else if (n > 1_000_000) e.reward = 'That reward looks too large.'
  }
  return e
}

interface Props { kind: ItemType; existing?: OwnerItem }

export function ReportForm({ kind, existing }: Props) {
  const { user, profile } = useAuth()
  const { categories, localities, city, categoryLabel } = useCatalog()
  const { t } = useI18n()
  const toast = useToast()
  const nav = useNavigate()
  const editing = !!existing

  const [s, setS] = useState<FormState>(() => initialState(kind, existing))
  const [photos, setPhotos] = useState<PhotoEntry[]>(() => existing?.image_urls.map((url) => ({ id: url, kind: 'existing' as const, url })) ?? [])
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState<null | 'upload' | 'save'>(null)
  const [ai, setAi] = useState<AiState>({ status: 'idle' })
  const aiTicket = useRef(0)
  const topRef = useRef<HTMLDivElement>(null)
  const set = useCallback(<K extends keyof FormState>(k: K, v: FormState[K]) => { setS((p) => ({ ...p, [k]: v })); setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e)) }, [])

  const dateLabel = kind === 'lost' ? 'Date lost' : 'Date found'
  const localityOptions = useMemo(() => localities.filter((l) => l.kind === 'locality').map((l) => l.name), [localities])
  const newPhotos = photos.filter((p): p is Extract<PhotoEntry, { kind: 'new' }> => p.kind === 'new')

  // ---------------------------------------------------------------- AI
  const runAnalysis = useCallback(async (list: PhotoEntry[] = photos) => {
    const blobs = list.filter((p): p is Extract<PhotoEntry, { kind: 'new' }> => p.kind === 'new').map((p) => p.prepared.blob)
    if (!blobs.length) { toast.info('Add a new photo first', 'AI analysis works on photos you upload now.'); return }
    const ticket = ++aiTicket.current
    setAi({ status: 'loading' })
    try {
      const r = await analyzeImages(blobs, kind)
      if (ticket !== aiTicket.current) return
      setAi(r.configured ? { status: 'ready', analysis: r.analysis, applied: false } : { status: 'unconfigured', message: r.message })
    } catch (e) {
      if (ticket === aiTicket.current) setAi({ status: 'error', message: errorMessage(e) })
    }
  }, [photos, kind, toast])

  const applyAi = () => {
    if (ai.status !== 'ready') return
    const a = ai.analysis
    const slug = categories.some((c) => c.slug === a.category) ? a.category : s.category
    setS((p) => ({
      ...p, category: slug || p.category, colour: a.colour || p.colour, brand: a.brand || p.brand,
      title: p.title.trim() ? p.title : a.title, description: p.description.trim() ? p.description : a.description,
    }))
    setErrors((e) => ({ ...e, category: undefined, title: undefined, description: undefined }))
    setAi({ ...ai, applied: true })
    toast.info('Suggestions applied', 'Please review and edit anything that isn’t right.')
  }

  // ---------------------------------------------------------------- submit
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!user) return
    const errs = validate(kind, s)
    setErrors(errs)
    if (Object.keys(errs).length) {
      toast.error('Please fix the highlighted fields')
      requestAnimationFrame(() => document.querySelector('[aria-invalid="true"], [data-error="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
      return
    }
    try {
      setSaving('upload')
      const uploaded = await uploadImages(user.id, newPhotos.map((p) => p.prepared.blob))
      let u = 0
      const urls = photos.map((p) => (p.kind === 'existing' ? p.url : uploaded[u++]))
      setSaving('save')

      const analysis = ai.status === 'ready' ? ai.analysis : null
      const payload: ReportPayload = {
        title: s.title, description: s.description, category: s.category, colour: s.colour || null, brand: s.brand || null,
        image_urls: urls,
        ai_attributes: analysis ? { category: s.category, colour: (s.colour || analysis.colour).toLowerCase(), brand: s.brand || analysis.brand, shape: analysis.shape, material: analysis.material, secondary_colours: analysis.secondary_colours, features: analysis.features, confidence: analysis.confidence } : (existing?.ai_attributes ?? null),
        ai_engine: analysis || existing?.ai_attributes ? 'gemini' : null,
        date: s.date, time: s.time || null, locality: s.locality, landmark: s.landmark || null,
        latitude: s.position!.lat, longitude: s.position!.lng, contact_preference: s.contact,
        verification_question: s.question || null, city_id: city.id || null,
        ...(kind === 'lost' ? { reward_amount: s.reward ? Number(s.reward) : null } : { custody_status: s.custody, custody_details: s.custodyDetails || null, private_notes: s.privateNotes || null }),
      }
      const saved = editing ? await updateReport(kind, existing!.id, payload) : await createReport(kind, user.id, payload)
      if (editing) void removeImages(existing!.image_urls.filter((u2) => !urls.includes(u2)))
      newPhotos.forEach((p) => URL.revokeObjectURL(p.prepared.previewUrl))

      toast.success(editing ? 'Report updated' : 'Report submitted', `Report ID ${saved.report_code}`)
      if (!editing) void announceMatches(saved.id, toast)
      nav(`/item/${saved.id}?type=${kind}${editing ? '' : '&created=1'}`)
    } catch (e) {
      toast.error('Could not save your report', errorMessage(e))
    } finally { setSaving(null) }
  }

  useEffect(() => () => { aiTicket.current++ }, [])
  const busy = saving !== null
  const accent = kind === 'lost' ? 'text-lost-400' : 'text-found-400'

  return (
    <form onSubmit={submit} noValidate className="space-y-6 pb-28" ref={topRef as never}>
      {/* 1 – photos */}
      <Section n={1} title={t('form.photos')} sub="Clear photos are the single biggest factor in a successful match." accent={accent}>
        <PhotoUploader photos={photos} onChange={setPhotos} disabled={busy}
          onAdded={(added) => { if (ai.status === 'idle' || ai.status === 'unconfigured') void runAnalysis([...photos, ...added]) }} />
        <AiSuggestions state={ai} canAnalyze={newPhotos.length > 0} onApply={applyAi} onDismiss={() => setAi({ status: 'idle' })} onRetry={() => void runAnalysis()} />
      </Section>

      {/* 2 – details */}
      <Section n={2} title={t('form.details')} accent={accent}>
        <div className="space-y-5">
          <Input label="Item name" required value={s.title} maxLength={120} onChange={(e) => set('title', e.target.value)} error={errors.title} placeholder={kind === 'lost' ? 'e.g. Black Wildcraft backpack' : 'e.g. Black backpack with red zips'} />
          <div data-error={!!errors.category}>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Category <span className="text-lost-400">*</span></p>
            <div role="radiogroup" aria-label="Category" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {categories.map((c) => (
                <button key={c.slug} type="button" role="radio" aria-checked={s.category === c.slug} onClick={() => set('category', c.slug)}
                  className={cn('flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-medium transition',
                    s.category === c.slug ? 'border-brand-400/70 bg-brand-500/20 text-white shadow-glow' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white')}>
                  <CategoryIcon icon={c.icon} className="h-5 w-5" /><span className="text-center leading-tight">{categoryLabel(c.slug)}</span></button>))}
            </div>
            {errors.category && <p role="alert" className="mt-1.5 text-xs text-lost-400">{errors.category}</p>}
            {s.category === 'pets' && <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Pets: mention breed, age, collar, microchip and temperament, and include a clear face photo.</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="Main colour" value={s.colour} maxLength={40} onChange={(e) => set('colour', e.target.value)} placeholder="e.g. black, navy blue" />
            <Input label="Brand or identifying feature" value={s.brand} maxLength={60} onChange={(e) => set('brand', e.target.value)} placeholder="e.g. Wildcraft, Samsung" />
          </div>
          <Textarea label="Description" required value={s.description} maxLength={2000} onChange={(e) => set('description', e.target.value)} error={errors.description}
            hint={kind === 'found' ? 'Describe the item – but keep one detail back (see “Private details”) to verify the real owner.' : 'Colour, brand, marks, stickers, what is inside, condition…'} placeholder="Describe the item in as much detail as you can" />
        </div>
      </Section>

      {/* 3 – when */}
      <Section n={3} title={t('form.when')} accent={accent}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label={dateLabel} required type="date" max={todayISO()} value={s.date} onChange={(e) => set('date', e.target.value)} error={errors.date} />
          <Input label="Approximate time" type="time" value={s.time} onChange={(e) => set('time', e.target.value)} hint="Optional – a rough time helps." />
        </div>
      </Section>

      {/* 4 – where */}
      <Section n={4} title={t('form.where')} sub={`Tap the map to drop a pin. Only an approximate area (~300 m) is shown publicly.`} accent={accent}>
        <div className="mb-5 grid gap-5 sm:grid-cols-2">
          <div>
            <Input label="Locality" required list="locality-list" value={s.locality} onChange={(e) => set('locality', e.target.value)} error={errors.locality} placeholder="e.g. Navrangpura" autoComplete="off" />
            <datalist id="locality-list">{localityOptions.map((n) => <option key={n} value={n} />)}</datalist>
          </div>
          <Input label="Landmark" value={s.landmark} onChange={(e) => set('landmark', e.target.value)} placeholder="e.g. Near Law Garden gate" />
        </div>
        <div data-error={!!errors.position}>
          <MapPicker value={s.position} error={errors.position}
            onChange={(p, meta) => { setS((prev) => ({ ...prev, position: p, locality: meta?.locality && (!prev.locality.trim() || localityOptions.includes(prev.locality)) ? meta.locality : prev.locality })); setErrors((e) => ({ ...e, position: undefined, locality: undefined })) }} />
        </div>
      </Section>

      {/* 5 – extras */}
      <Section n={5} title={t('form.extra')} accent={accent}>
        <div className="space-y-6">
          {kind === 'found' && (
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Where is the item now?</p>
              <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
                {CUSTODY.map(({ value, label, hint, icon: Icon }) => (
                  <Choice key={value} checked={s.custody === value} onClick={() => set('custody', value)} icon={<Icon className="h-4 w-4" />} label={label} hint={hint} />))}
              </div>
              {s.custody !== 'with_finder' && <Input wrapperClassName="mt-3" label="Where exactly?" value={s.custodyDetails} onChange={(e) => set('custodyDetails', e.target.value)} placeholder="e.g. Vastrapur police station, desk 2" maxLength={300} />}
            </div>)}
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">How should people reach you?</p>
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
              {CONTACT.map(({ value, label, hint, icon: Icon }) => <Choice key={value} checked={s.contact === value} onClick={() => set('contact', value)} icon={<Icon className="h-4 w-4" />} label={label} hint={hint} />)}
            </div>
            {s.contact === 'phone' && !profile?.phone && <p className="mt-2 text-xs text-amber-300">You haven’t added a phone number to your profile yet – add one so it can be shared after approval.</p>}
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />Your phone number and e-mail are never shown publicly.</p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label={kind === 'lost' ? 'Verification question for finders (optional)' : 'Verification question for claimants (optional)'} value={s.question} maxLength={300} onChange={(e) => set('question', e.target.value)}
              placeholder={kind === 'lost' ? 'e.g. What is on the lock screen?' : 'e.g. What is inside the wallet?'} hint="Shown publicly – do NOT include the answer." />
            {kind === 'lost' && <Input label="Reward in ₹ (optional)" type="number" min="0" step="50" inputMode="numeric" value={s.reward} onChange={(e) => set('reward', e.target.value)} error={errors.reward} placeholder="e.g. 500"
              hint="Paid directly by you after recovery – FindIt doesn’t handle money." />}
          </div>
          {kind === 'found' && <Textarea label="Private details (only you can see this)" value={s.privateNotes} maxLength={1000} onChange={(e) => set('privateNotes', e.target.value)}
            placeholder="Hidden marks, contents, serial numbers you will use to verify the owner" hint="Never published. Use it to check a claimant’s answers." className="min-h-[80px]" />}
        </div>
      </Section>

      {/* sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-900/80 p-3 backdrop-blur-xl">
        <div className="container-page flex items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-400 sm:block">{saving === 'upload' ? 'Uploading photos…' : saving === 'save' ? 'Saving report…' : 'Nothing is published until you press Submit.'}</p>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={() => nav(-1)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant={kind === 'lost' ? 'lost' : 'found'} size="lg" loading={busy}>{editing ? 'Save changes' : kind === 'lost' ? 'Submit lost report' : 'Submit found report'}</Button>
          </div>
        </div>
      </div>
    </form>
  )
}

async function announceMatches(itemId: string, toast: ReturnType<typeof useToast>) {
  try {
    const ms = (await fetchMyMatches()).filter((m) => m.lost_item_id === itemId || m.found_item_id === itemId)
    if (!ms.length) return
    toast.success(`${ms.length} potential match${ms.length > 1 ? 'es' : ''} found`, 'Open Matches to review them.')
    void rescoreWithAI(ms.map((m) => m.id)).catch(() => undefined)   // best-effort Gemini upgrade
  } catch { /* matching is best-effort */ }
}

function Section({ n, title, sub, accent, children }: { n: number; title: string; sub?: string; accent: string; children: React.ReactNode }) {
  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/[0.07] font-display text-sm font-semibold', accent)}>{n}</span>
        <div><h2 className="text-lg font-semibold">{title}</h2>{sub && <p className="mt-0.5 text-sm text-slate-400">{sub}</p>}</div>
      </div>
      {children}
    </GlassCard>
  )
}

function Choice({ checked, onClick, icon, label, hint }: { checked: boolean; onClick: () => void; icon: React.ReactNode; label: string; hint: string }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onClick}
      className={cn('flex items-start gap-3 rounded-xl border p-3 text-left transition', checked ? 'border-brand-400/70 bg-brand-500/15 shadow-glow' : 'border-white/10 bg-white/[0.03] hover:border-white/25')}>
      <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg', checked ? 'bg-brand-500/30 text-white' : 'bg-white/[0.06] text-slate-400')}>{icon}</span>
      <span><span className="block text-sm font-medium text-white">{label}</span><span className="block text-xs text-slate-400">{hint}</span></span>
    </button>
  )
}
