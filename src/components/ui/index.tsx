import { forwardRef, useEffect, useId, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ItemStatus, ItemType } from '@/types/db'
import { useI18n } from '@/contexts/I18nContext'

// ------------------------------------------------------------------ Button
type Variant = 'primary' | 'glass' | 'ghost' | 'danger' | 'lost' | 'found' | 'success'
type Size = 'sm' | 'md' | 'lg' | 'icon'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-gradient text-white shadow-glow hover:brightness-110 active:brightness-95',
  glass: 'border border-white/12 bg-white/[0.06] text-slate-100 backdrop-blur-md hover:bg-white/[0.11] hover:border-white/25',
  ghost: 'text-slate-300 hover:bg-white/[0.08] hover:text-white',
  danger: 'border border-lost-500/40 bg-lost-500/15 text-lost-300 hover:bg-lost-500/25',
  lost: 'bg-gradient-to-br from-lost-400 to-lost-600 text-white shadow-glow-lost hover:brightness-110',
  found: 'bg-gradient-to-br from-found-400 to-found-600 text-white shadow-glow-found hover:brightness-110',
  success: 'border border-found-500/40 bg-found-500/15 text-found-300 hover:bg-found-500/25',
}
const SIZES: Record<Size, string> = { sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs', md: 'h-10 gap-2 rounded-xl px-4 text-sm', lg: 'h-12 gap-2 rounded-xl px-6 text-base', icon: 'h-10 w-10 rounded-xl' }

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; loading?: boolean }
export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cn('inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition duration-200 disabled:pointer-events-none disabled:opacity-50', VARIANTS[variant], SIZES[size], extra)

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ variant = 'primary', size = 'md', loading, className, children, disabled, type = 'button', ...rest }, ref) => (
  <button ref={ref} type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)} {...rest}>
    {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
))
Button.displayName = 'Button'

// ------------------------------------------------------------------ Form fields
interface FieldShellProps { label?: string; hint?: string; error?: string | null; required?: boolean; children: (id: string, describedBy?: string) => ReactNode; className?: string }
export function FieldShell({ label, hint, error, required, children, className }: FieldShellProps) {
  const id = useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">{label}{required && <span className="ml-0.5 text-lost-400" aria-hidden>*</span>}</label>}
      {children(id, describedBy)}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1.5 text-xs text-lost-400">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

type CommonField = { label?: string; hint?: string; error?: string | null; wrapperClassName?: string }
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & CommonField>(({ label, hint, error, wrapperClassName, className, required, ...rest }, ref) => (
  <FieldShell label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
    {(id, d) => <input id={id} ref={ref} required={required} aria-invalid={!!error} aria-describedby={d} className={cn('field', className)} {...rest} />}
  </FieldShell>
))
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & CommonField>(({ label, hint, error, wrapperClassName, className, required, ...rest }, ref) => (
  <FieldShell label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
    {(id, d) => <textarea id={id} ref={ref} required={required} aria-invalid={!!error} aria-describedby={d} className={cn('field min-h-[96px] resize-y', className)} {...rest} />}
  </FieldShell>
))
Textarea.displayName = 'Textarea'

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & CommonField>(({ label, hint, error, wrapperClassName, className, required, children, ...rest }, ref) => (
  <FieldShell label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
    {(id, d) => <select id={id} ref={ref} required={required} aria-invalid={!!error} aria-describedby={d} className={cn('field', className)} {...rest}>{children}</select>}
  </FieldShell>
))
Select.displayName = 'Select'

// ------------------------------------------------------------------ Surfaces
export function GlassCard({ className, strong, hover, ...rest }: HTMLAttributes<HTMLDivElement> & { strong?: boolean; hover?: boolean }) {
  return <div className={cn(strong ? 'glass-strong' : 'glass', hover && 'glass-hover', className)} {...rest} />
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return <span role="status" className={cn('inline-flex items-center gap-2 text-slate-400', className)}><Loader2 className="h-5 w-5 animate-spin text-brand-400" aria-hidden /><span className={label ? '' : 'sr-only'}>{label ?? 'Loading'}</span></span>
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} aria-hidden />

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return <div className="grid min-h-[50vh] place-items-center"><Spinner label={label} /></div>
}

export function EmptyState({ icon, title, children, action, className }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('glass flex flex-col items-center px-6 py-14 text-center', className)}>
      {icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-white/[0.06] text-brand-300">{icon}</div>}
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      {children && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-400">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="glass flex flex-col items-center gap-3 border-lost-500/30 px-6 py-10 text-center">
      <p className="text-sm text-lost-300">{message}</p>
      {onRetry && <Button variant="glass" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  )
}

// ------------------------------------------------------------------ Badges
export function Badge({ className, tone = 'neutral', ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'brand' | 'lost' | 'found' | 'amber' | 'violet' }) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.06] text-slate-300', brand: 'border-brand-400/30 bg-brand-500/15 text-brand-300',
    lost: 'border-lost-400/30 bg-lost-500/15 text-lost-300', found: 'border-found-400/30 bg-found-500/15 text-found-300',
    amber: 'border-amber-400/30 bg-amber-500/15 text-amber-300', violet: 'border-violet-400/30 bg-violet-500/15 text-violet-400',
  }
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium', tones[tone], className)} {...rest} />
}

export const TypeBadge = ({ type }: { type: ItemType }) => <Badge tone={type === 'lost' ? 'lost' : 'found'} className="uppercase tracking-wide">{type}</Badge>

const STATUS_TONE: Record<ItemStatus, 'neutral' | 'brand' | 'amber' | 'found' | 'violet'> = {
  open: 'brand', potential_match: 'violet', claim_pending: 'amber', verified: 'found', recovered: 'found', closed: 'neutral',
}
export function StatusBadge({ status }: { status: ItemStatus }) {
  const { t } = useI18n()
  return <Badge tone={STATUS_TONE[status]}>{t(`status.${status}`)}</Badge>
}

// ------------------------------------------------------------------ Modal
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm" onClick={onClose} aria-hidden />
          <motion.div role="dialog" aria-modal="true" aria-label={title}
            initial={{ opacity: 0, y: 28, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }} transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            className={cn('glass-strong relative flex max-h-[92dvh] w-full flex-col rounded-b-none sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <h2 className="text-lg font-semibold">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="overflow-y-auto px-5 py-5">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 px-5 py-4">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, loading, onConfirm, onClose }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <div className="text-sm leading-relaxed text-slate-300">{message}</div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Misc
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cn('inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1 backdrop-blur-md', className)}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn('rounded-lg px-3.5 py-1.5 text-sm font-medium transition', value === o.value ? 'bg-white/[0.14] text-white shadow-sm' : 'text-slate-400 hover:text-white')}>{o.label}</button>
      ))}
    </div>
  )
}

export function ScoreRing({ value, size = 64, engine }: { value: number; size?: number; engine?: 'gemini' | 'fallback' }) {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, pct = Math.round(value * 100)
  const tone = value >= 0.75 ? '#34d399' : value >= 0.6 ? '#5f94ff' : '#fbbf24'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${pct} percent similarity${engine === 'fallback' ? ' (fallback estimate)' : ''}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} style={{ transition: 'stroke-dashoffset .8s ease' }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-sm font-semibold text-white">{pct}%</span>
    </div>
  )
}

export function Stat({ icon, label, value, tone = 'brand' }: { icon: ReactNode; label: string; value: ReactNode; tone?: 'brand' | 'lost' | 'found' | 'violet' }) {
  const tones = { brand: 'from-brand-500/25 text-brand-300', lost: 'from-lost-500/25 text-lost-300', found: 'from-found-500/25 text-found-300', violet: 'from-violet-500/25 text-violet-400' }
  return (
    <GlassCard className="flex items-center gap-4 p-5">
      <div className={cn('grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br to-transparent', tones[tone])}>{icon}</div>
      <div><p className="font-display text-2xl font-semibold text-white">{value}</p><p className="text-xs text-slate-400">{label}</p></div>
    </GlassCard>
  )
}

export function SectionHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-2xl font-semibold sm:text-3xl">{title}</h2>{sub && <p className="mt-1 text-sm text-slate-400">{sub}</p>}</div>
      {action}
    </div>
  )
}
