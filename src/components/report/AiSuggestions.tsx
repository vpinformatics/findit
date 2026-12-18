import { Loader2, RefreshCw, Sparkles, Wand2, X } from 'lucide-react'
import { Badge, Button, GlassCard } from '@/components/ui'
import { useCatalog } from '@/contexts/CatalogContext'
import type { ImageAnalysis } from '@/api/ai'

export type AiState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'unconfigured'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; analysis: ImageAnalysis; applied: boolean }

export function AiSuggestions({ state, onApply, onDismiss, onRetry, canAnalyze }: { state: AiState; onApply: () => void; onDismiss: () => void; onRetry: () => void; canAnalyze: boolean }) {
  const { categoryLabel } = useCatalog()
  if (state.status === 'idle') {
    return canAnalyze ? (
      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <p className="flex items-center gap-2 text-xs text-slate-400"><Sparkles className="h-4 w-4 text-violet-400" />Let AI suggest the category, colour and a short description from your photos.</p>
        <Button size="sm" variant="glass" onClick={onRetry}><Wand2 className="h-3.5 w-3.5" />Analyse</Button>
      </div>) : null
  }
  if (state.status === 'loading') {
    return <div className="mt-3 flex items-center gap-3 rounded-xl border border-brand-400/25 bg-brand-500/10 px-4 py-3 text-sm text-brand-200"><Loader2 className="h-4 w-4 animate-spin" />Analysing your photos with Gemini…</div>
  }
  if (state.status === 'unconfigured') {
    return <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs leading-relaxed text-slate-400"><span className="font-medium text-slate-300">AI image analysis is not enabled on this server.</span> {state.message} You can fill in the details yourself – matching still works using category, text, place and date.</div>
  }
  if (state.status === 'error') {
    return <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-lost-400/30 bg-lost-500/10 px-4 py-3 text-xs text-lost-300">{state.message}<Button size="sm" variant="ghost" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Retry</Button></div>
  }
  const a = state.analysis
  return (
    <GlassCard className="mt-3 border-violet-400/25 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-violet-400" /><h4 className="text-sm font-semibold">AI suggestions</h4>
          <Badge tone="violet">{Math.round(a.confidence * 100)}% confident</Badge></div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss suggestions" className="rounded-md p-1 text-slate-500 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <Row k="Category" v={categoryLabel(a.category)} />
        <Row k="Colour" v={a.colour} />
        {a.brand && <Row k="Brand" v={a.brand} />}
        {a.shape && <Row k="Shape" v={a.shape} />}
        <Row k="Title" v={a.title} wide />
        <Row k="Description" v={a.description} wide />
        {a.features.length > 0 && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Distinguishing features</dt><dd className="mt-1 flex flex-wrap gap-1.5">{a.features.map((f) => <Badge key={f}>{f}</Badge>)}</dd></div>}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onApply} disabled={state.applied}><Wand2 className="h-3.5 w-3.5" />{state.applied ? 'Applied – review below' : 'Apply to form'}</Button>
        <Button size="sm" variant="ghost" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Re-analyse</Button>
        <p className="text-[11px] text-slate-500">Suggestions are only a starting point. Nothing is saved until you press Submit.</p>
      </div>
    </GlassCard>
  )
}

const Row = ({ k, v, wide }: { k: string; v: string; wide?: boolean }) => (
  <div className={wide ? 'sm:col-span-2' : ''}><dt className="text-xs text-slate-500">{k}</dt><dd className="capitalize-first text-slate-200">{v || '—'}</dd></div>
)
