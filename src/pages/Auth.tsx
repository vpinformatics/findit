import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, KeyRound, Lock, MailCheck } from 'lucide-react'
import { Button, GlassCard, Input, Select } from '@/components/ui'
import { LogoMark } from '@/components/Logo'
import { useAuth } from '@/contexts/AuthContext'
import { useI18n } from '@/contexts/I18nContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { LANGS } from '@/i18n/dictionary'
import type { Lang } from '@/types/db'

function AuthLayout({ title, subtitle, children, footer, icon }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="container-page grid min-h-[calc(100dvh-5rem)] place-items-center py-10">
      <GlassCard strong className="w-full max-w-md p-7 sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center">{icon ?? <LogoMark className="h-14 w-14" />}</div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-400">{subtitle}</p>
        </div>
        {children}
        {footer && <div className="mt-6 text-center text-sm text-slate-400">{footer}</div>}
      </GlassCard>
    </div>
  )
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function Login() {
  const { signIn, session, loading } = useAuth()
  const nav = useNavigate(); const loc = useLocation(); const toast = useToast()
  const from = (loc.state as { from?: string } | null)?.from ?? '/dashboard'
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  if (!loading && session) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!EMAIL_RE.test(email.trim())) errs.email = 'Enter a valid e-mail address.'
    if (!password) errs.password = 'Enter your password.'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try { await signIn(email, password); toast.success('Welcome back!'); nav(from, { replace: true }) }
    catch (err) {
      const m = errorMessage(err)
      setErrors({ form: /invalid login/i.test(m) ? 'E-mail or password is incorrect.' : /not confirmed/i.test(m) ? 'Please confirm your e-mail first – check your inbox.' : m })
    } finally { setBusy(false) }
  }
  return (
    <AuthLayout title="Welcome back" subtitle="Log in to track your reports, matches and claims."
      footer={<>New to FindIt? <Link to="/signup" className="font-medium text-brand-300 hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {errors.form && <p role="alert" className="rounded-xl border border-lost-400/30 bg-lost-500/10 px-3.5 py-2.5 text-sm text-lost-300">{errors.form}</p>}
        <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} placeholder="you@example.com" required />
        <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        <div className="text-right"><Link to="/forgot-password" className="text-xs text-brand-300 hover:underline">Forgot password?</Link></div>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Log in</Button>
      </form>
    </AuthLayout>
  )
}

function passwordStrength(p: string) {
  let n = 0
  if (p.length >= 8) n++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) n++; if (/\d/.test(p)) n++; if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) n++
  return n
}

export function Signup() {
  const { signUp, session, loading } = useAuth()
  const { lang } = useI18n()
  const nav = useNavigate(); const toast = useToast()
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '', language: lang as Lang })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))
  if (!loading && session && !sent) return <Navigate to="/dashboard" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (f.fullName.trim().length < 2) errs.fullName = 'Enter your full name.'
    if (!EMAIL_RE.test(f.email.trim())) errs.email = 'Enter a valid e-mail address.'
    if (f.phone && !/^[+0-9 ()-]{7,20}$/.test(f.phone.trim())) errs.phone = 'Use digits, spaces, + or - (7–20 characters).'
    if (f.password.length < 8) errs.password = 'Use at least 8 characters.'
    if (f.confirm !== f.password) errs.confirm = 'Passwords do not match.'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const r = await signUp({ email: f.email, password: f.password, fullName: f.fullName, phone: f.phone, language: f.language })
      if (r.needsConfirmation) setSent(true)
      else { toast.success('Account created', 'Welcome to FindIt!'); nav('/dashboard', { replace: true }) }
    } catch (err) {
      const m = errorMessage(err)
      setErrors({ form: /already registered|already exists/i.test(m) ? 'An account with this e-mail already exists. Try logging in.' : m })
    } finally { setBusy(false) }
  }

  if (sent) return (
    <AuthLayout title="Check your inbox" subtitle={`We sent a confirmation link to ${f.email}.`} icon={<MailCheck className="h-12 w-12 text-brand-400" />}
      footer={<Link to="/login" className="font-medium text-brand-300 hover:underline">Back to log in</Link>}>
      <p className="text-center text-sm text-slate-400">Open the link in the e-mail to activate your account, then log in.</p>
    </AuthLayout>)

  const strength = passwordStrength(f.password)
  return (
    <AuthLayout title="Create your account" subtitle="Report, search and recover belongings across Ahmedabad."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-brand-300 hover:underline">Log in</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {errors.form && <p role="alert" className="rounded-xl border border-lost-400/30 bg-lost-500/10 px-3.5 py-2.5 text-sm text-lost-300">{errors.form}</p>}
        <Input label="Full name" autoComplete="name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} required />
        <Input label="E-mail" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={errors.email} required />
        <Input label="Phone (optional)" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} error={errors.phone} placeholder="+91 …" hint="Never shown publicly." />
        <div>
          <Input label="Password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} error={errors.password} required />
          {f.password && <div className="mt-2 flex gap-1" aria-hidden>{[1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= strength ? (strength <= 1 ? 'bg-lost-500' : strength === 2 ? 'bg-amber-400' : 'bg-found-500') : 'bg-white/10'}`} />)}</div>}
        </div>
        <Input label="Confirm password" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} error={errors.confirm} required />
        <Select label="Preferred language" value={f.language} onChange={set('language')}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.native} ({l.label})</option>)}</Select>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Create account</Button>
      </form>
    </AuthLayout>
  )
}

export function ForgotPassword() {
  const { sendPasswordReset } = useAuth()
  const [email, setEmail] = useState(''); const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!EMAIL_RE.test(email.trim())) { setError('Enter a valid e-mail address.'); return }
    setBusy(true); setError(null)
    try { await sendPasswordReset(email); setDone(true) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <AuthLayout title="Reset your password" subtitle="We’ll e-mail you a secure link." icon={done ? <CheckCircle2 className="h-12 w-12 text-found-400" /> : <KeyRound className="h-12 w-12 text-brand-400" />}
      footer={<Link to="/login" className="font-medium text-brand-300 hover:underline">Back to log in</Link>}>
      {done ? <p className="text-center text-sm text-slate-300">If an account exists for <b>{email}</b>, a reset link is on its way. Check your spam folder too.</p> : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} required />
          <Button type="submit" size="lg" className="w-full" loading={busy}>Send reset link</Button>
        </form>)}
    </AuthLayout>
  )
}

export function ResetPassword() {
  const { updatePassword, session, loading, passwordRecovery } = useAuth()
  const nav = useNavigate(); const toast = useToast()
  const [pw, setPw] = useState(''); const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false)
  if (!loading && !session && !passwordRecovery) return (
    <AuthLayout title="Link expired" subtitle="This password-reset link is invalid or has expired." footer={<Link to="/forgot-password" className="font-medium text-brand-300 hover:underline">Request a new link</Link>}><span /></AuthLayout>)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (pw.length < 8) errs.pw = 'Use at least 8 characters.'
    if (confirm !== pw) errs.confirm = 'Passwords do not match.'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try { await updatePassword(pw); toast.success('Password updated'); nav('/dashboard', { replace: true }) } catch (err) { setErrors({ pw: errorMessage(err) }) } finally { setBusy(false) }
  }
  return (
    <AuthLayout title="Choose a new password" subtitle="Pick something you haven’t used before." icon={<Lock className="h-12 w-12 text-brand-400" />}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} error={errors.pw} required />
        <Input label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} required />
        <Button type="submit" size="lg" className="w-full" loading={busy}>Update password</Button>
      </form>
    </AuthLayout>
  )
}


