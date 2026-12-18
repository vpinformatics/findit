import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

type Kind = 'success' | 'error' | 'info' | 'warning'
interface Toast { id: number; kind: Kind; title: string; description?: string }
interface ToastApi { push: (kind: Kind, title: string, description?: string) => void; success: (t: string, d?: string) => void; error: (t: string, d?: string) => void; info: (t: string, d?: string) => void }
const ToastContext = createContext<ToastApi | null>(null)

const ICONS = { success: CheckCircle2, error: XCircle, info: Info, warning: TriangleAlert }
const TONES: Record<Kind, string> = { success: 'text-found-400', error: 'text-lost-400', info: 'text-brand-300', warning: 'text-amber-300' }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const idRef = useRef(0)
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback((kind: Kind, title: string, description?: string) => {
    const id = ++idRef.current
    setToasts((t) => [...t.slice(-3), { id, kind, title, description }])
    setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4500)
  }, [dismiss])
  const api = useMemo<ToastApi>(() => ({
    push, success: (t, d) => push('success', t, d), error: (t, d) => push('error', t, d), info: (t, d) => push('info', t, d),
  }), [push])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6" role="status" aria-live="polite">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = ICONS[t.kind]
            return (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: -14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
                className="glass-strong pointer-events-auto flex w-full max-w-sm items-start gap-3 p-3.5">
                <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', TONES[t.kind])} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">{t.title}</p>
                  {t.description && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{t.description}</p>}
                </div>
                <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="rounded-md p-1 text-slate-500 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const v = useContext(ToastContext)
  if (!v) throw new Error('useToast must be used inside <ToastProvider>')
  return v
}
