import { Database, KeyRound, TerminalSquare } from 'lucide-react'
import { LogoMark } from '@/components/Logo'

export function SetupNotice() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="glass-strong w-full max-w-2xl p-8">
        <div className="mb-6 flex items-center gap-3"><LogoMark /><h1 className="text-2xl font-semibold">Connect FindIt to Supabase</h1></div>
        <p className="text-sm leading-relaxed text-slate-300">The app is built, but it can’t find your Supabase project yet. This takes about five minutes:</p>
        <ol className="mt-5 space-y-4 text-sm text-slate-300">
          <li className="flex gap-3"><Database className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" /><span>Create a project at supabase.com and run the SQL files in <code className="rounded bg-white/10 px-1.5 py-0.5">supabase/migrations</code> (in order) in the SQL editor.</span></li>
          <li className="flex gap-3"><KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" /><span>Copy <code className="rounded bg-white/10 px-1.5 py-0.5">.env.example</code> to <code className="rounded bg-white/10 px-1.5 py-0.5">.env.local</code> and set <code className="rounded bg-white/10 px-1.5 py-0.5">VITE_SUPABASE_URL</code> and <code className="rounded bg-white/10 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code>.</span></li>
          <li className="flex gap-3"><TerminalSquare className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" /><span>Restart <code className="rounded bg-white/10 px-1.5 py-0.5">npm run dev</code>. Full instructions are in <code className="rounded bg-white/10 px-1.5 py-0.5">README.md</code>.</span></li>
        </ol>
      </div>
    </div>
  )
}
