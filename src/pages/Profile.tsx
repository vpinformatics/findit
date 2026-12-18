import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Camera, KeyRound, Loader2, Save } from 'lucide-react'
import { AppShell } from '@/components/layout/AppShell'
import { Button, GlassCard, Input, Select } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { supabase, errorMessage } from '@/lib/supabase'
import { prepareImage } from '@/lib/image'
import type { Lang } from '@/types/db'

export default function Profile() {
  const { t, setLang } = useI18n()
  const { user, profile, refreshProfile, updatePassword } = useAuth()
  const { localities } = useCatalog()
  const toast = useToast()
  const [f, setF] = useState({ full_name: profile?.full_name ?? '', phone: profile?.phone ?? '', preferred_language: (profile?.preferred_language ?? 'en') as Lang, alert_locality: profile?.alert_locality ?? '' })
  const [saving, setSaving] = useState(false); const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({})
  const [pw, setPw] = useState({ a: '', b: '' }); const [pwBusy, setPwBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  if (!user || !profile) return null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const er: typeof errors = {}
    if (f.full_name.trim().length < 2) er.name = 'Enter your name.'
    if (f.phone.trim() && !/^[+]?[0-9 ()-]{7,16}$/.test(f.phone.trim())) er.phone = 'Enter a valid phone number.'
    setErrors(er); if (Object.keys(er).length) return
    setSaving(true)
    try {
      const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone: f.phone.trim() || null, preferred_language: f.preferred_language, alert_locality: f.alert_locality || null }).eq('id', user.id)
      if (error) throw error
      setLang(f.preferred_language); await refreshProfile(); toast.success('Profile saved')
    } catch (err) { toast.error('Could not save', errorMessage(err)) } finally { setSaving(false) }
  }

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]; e.target.value = ''
    if (!picked) return
    setUploading(true)
    try {
      const prepared = await prepareImage(picked, 512)
      const path = `${user.id}/avatar-${Date.now()}.jpg`
      const up = await supabase.storage.from('avatars').upload(path, prepared.blob, { contentType: 'image/jpeg', upsert: true })
      if (up.error) throw up.error
      const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id)
      if (error) throw error
      await refreshProfile(); toast.success('Photo updated')
    } catch (err) { toast.error('Upload failed', errorMessage(err)) } finally { setUploading(false) }
  }

  const changePw = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.a.length < 8) { toast.error('Password too short', 'Use at least 8 characters.'); return }
    if (pw.a !== pw.b) { toast.error('Passwords don’t match'); return }
    setPwBusy(true)
    try { await updatePassword(pw.a); setPw({ a: '', b: '' }); toast.success('Password changed') } catch (err) { toast.error('Could not change password', errorMessage(err)) } finally { setPwBusy(false) }
  }
  const initials = (profile.full_name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()

  return (
    <AppShell title={t('profile.title')} subtitle="Only you can edit this. Your phone and e-mail are never shown publicly.">
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <GlassCard className="p-5 sm:p-6">
          <div className="mb-6 flex items-center gap-4">
            <button type="button" onClick={() => file.current?.click()} aria-label="Change profile photo" className="group relative h-20 w-20 overflow-hidden rounded-full border border-white/15 bg-brand-gradient">
              {profile.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-xl font-bold text-white">{initials}</span>}
              <span className="absolute inset-0 grid place-items-center bg-ink-950/60 opacity-0 transition group-hover:opacity-100">{uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}</span>
            </button>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={upload} />
            <div><p className="font-semibold text-white">{profile.full_name}</p><p className="text-sm text-slate-400">{user.email}</p>{profile.role === 'admin' && <p className="mt-1 text-xs text-violet-300">Administrator</p>}</div>
          </div>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
            <Input label="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} error={errors.name} required maxLength={80} wrapperClassName="sm:col-span-2" autoComplete="name" />
            <Input label="Phone" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} error={errors.phone} hint="Shared only if you choose phone contact and a claim is approved." autoComplete="tel" />
            <Select label={t('language')} value={f.preferred_language} onChange={(e) => setF({ ...f, preferred_language: e.target.value as Lang })}><option value="en">English</option><option value="hi">हिन्दी</option><option value="gu">ગુજરાતી</option></Select>
            <Select label="Nearby alerts" wrapperClassName="sm:col-span-2" value={f.alert_locality} onChange={(e) => setF({ ...f, alert_locality: e.target.value })} hint="Get notified when a new report appears in this area. We never track your live location.">
              <option value="">Off</option>{localities.filter((l) => l.kind === 'locality').map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}</Select>
            <div className="sm:col-span-2"><Button type="submit" loading={saving}><Save className="h-4 w-4" />Save changes</Button></div>
          </form>
        </GlassCard>
        <GlassCard className="h-fit p-5 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 text-brand-300" />Change password</h2>
          <form onSubmit={changePw} className="space-y-4">
            <Input label="New password" type="password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} autoComplete="new-password" minLength={8} />
            <Input label="Repeat password" type="password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} autoComplete="new-password" />
            <Button type="submit" variant="glass" loading={pwBusy}>Update password</Button>
          </form>
        </GlassCard>
      </div>
    </AppShell>
  )
}
