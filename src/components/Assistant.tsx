import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bot, Send, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { searchPublicItems } from '@/api/items'
import { useCatalog } from '@/contexts/CatalogContext'
import { useI18n } from '@/contexts/I18nContext'
import { cn } from '@/lib/utils'
import type { PublicItem } from '@/types/db'

interface Msg { from: 'bot' | 'me'; text: string; items?: PublicItem[]; links?: { to: string; label: string }[] }

const HELP = {
  lost: /\b(lost|missing|misplaced|gum|khoya|khovayu|ખોવાય|खो)/i, found: /\b(found|picked|mila|malyu|મળ્યું|मिला)/i,
  safe: /\b(safe|meet|handover|scam|fraud|verify|proof)/i, privacy: /\b(privacy|private|location|phone|number|email|gps)/i, ai: /\b(ai|match|percent|score|accuracy|gemini)/i,
}
const STOP = new Set('i a an the my is are was have has lost found please help me can you how do to of in at on near around for with and'.split(' '))

/** Rule-based helper: answers FAQs and searches the real database. Does not call an LLM, so there are no keys in the browser. */
export function Assistant() {
  const { t } = useI18n()
  const { categories, localities } = useCatalog()
  const [open, setOpen] = useState(false)
  const lift = useLocation().pathname.startsWith('/report-')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'bot', text: 'Hi! I can search reports for you ("black wallet Navrangpura"), explain how matching works, or tell you how to hand over an item safely. I’m a simple helper, not an AI – ask in English, Hindi or Gujarati keywords.',
    links: [{ to: '/report-lost', label: 'Report lost' }, { to: '/report-found', label: 'Report found' }] }])
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, open])

  const reply = async (q: string): Promise<Msg> => {
    if (HELP.safe.test(q)) return { from: 'bot', text: 'Safe handover: (1) the owner answers your private question, (2) you approve only if the answers are specific, (3) meet in a busy public place such as a police station or mall, (4) never pay in advance, (5) both confirm the handover in FindIt.' }
    if (HELP.privacy.test(q)) return { from: 'bot', text: 'Public map pins are snapped to a ~300 m grid and nudged, never exact. Your phone/e-mail stay hidden until a claim is approved and only if you chose to share them. Your live GPS is used on your device only when you press “Locate me”.' }
    if (HELP.ai.test(q) && !/\b(search|find|wallet|phone|bag)\b/i.test(q)) return { from: 'bot', text: 'Every new report is compared with opposite reports using category, text, colour/brand, distance and date (plus photo analysis when Gemini is configured). The percentage is a similarity estimate – never proof of ownership.', links: [{ to: '/matches', label: 'See my matches' }] }
    const words = q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))
    const loc = localities.find((l) => q.toLowerCase().includes(l.name.toLowerCase()))
    const cat = categories.find((c) => q.toLowerCase().includes(c.label.toLowerCase()) || q.toLowerCase().includes(c.slug.replace('_', ' ')))
    const terms = words.filter((w) => !(loc && loc.name.toLowerCase().includes(w)))
    const wantsFound = HELP.lost.test(q) && !HELP.found.test(q)    // someone who lost an item should see found reports
    const r = await searchPublicItems({ q: terms.slice(0, 3).join(' '), locality: loc?.name, category: cat?.slug, type: wantsFound ? 'found' : 'all', limit: 4 })
    if (!r.items.length) return { from: 'bot', text: `I found no public reports for “${terms.join(' ') || q}”${loc ? ` in ${loc.name}` : ''}. Report it so FindIt can match it as soon as something similar appears.`, links: [{ to: '/report-lost', label: 'Report lost' }, { to: '/report-found', label: 'Report found' }] }
    return { from: 'bot', text: `${r.count} public report${r.count > 1 ? 's' : ''} look relevant:`, items: r.items, links: [{ to: `/explore?q=${encodeURIComponent(terms.join(' '))}`, label: 'See all results' }] }
  }
  const send = async (e: FormEvent) => {
    e.preventDefault(); const q = text.trim(); if (!q) return
    setText(''); setMsgs((m) => [...m, { from: 'me', text: q }]); setBusy(true)
    try { const a = await reply(q); setMsgs((m) => [...m, a]) } catch { setMsgs((m) => [...m, { from: 'bot', text: 'Sorry – I couldn’t reach the database just now. Please try again.' }]) } finally { setBusy(false) }
  }
  return (
    <>
      <button onClick={() => setOpen((o) => !o)} aria-label={t('assistant.title')} aria-expanded={open} className={cn('fixed right-4 z-[900] grid h-12 w-12 place-items-center rounded-full bg-brand-gradient text-white shadow-glow transition hover:scale-105 sm:right-6', lift ? 'bottom-24 sm:bottom-24' : 'bottom-4 sm:bottom-6')}>
        {open ? <X className="h-5 w-5" /> : <Bot className="h-5 w-5" />}</button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.97 }} transition={{ duration: 0.18 }}
            role="dialog" aria-label={t('assistant.title')} className={cn('glass-strong fixed right-4 z-[900] flex h-[min(520px,70dvh)] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden sm:right-6', lift ? 'bottom-40' : 'bottom-20')}>
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3"><Bot className="h-4 w-4 text-brand-300" /><span className="text-sm font-semibold">{t('assistant.title')}</span><span className="ml-auto text-[10px] text-slate-500">rule-based</span></div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
              {msgs.map((m, i) => (
                <div key={i} className={cn('flex flex-col gap-1.5', m.from === 'me' ? 'items-end' : 'items-start')}>
                  <div className={cn('max-w-[88%] rounded-2xl px-3.5 py-2 text-sm', m.from === 'me' ? 'rounded-br-md bg-brand-gradient text-white' : 'rounded-bl-md border border-white/10 bg-white/[0.07] text-slate-100')}>{m.text}</div>
                  {m.items?.map((it) => <Link key={it.id} to={`/item/${it.id}`} onClick={() => setOpen(false)} className="glass glass-hover w-[88%] p-2.5 text-xs"><span className={cn('mr-1.5 font-semibold uppercase', it.item_type === 'lost' ? 'text-lost-300' : 'text-found-300')}>{it.item_type}</span><span className="text-white">{it.title}</span><span className="block text-slate-400">{it.locality}</span></Link>)}
                  {m.links && <div className="flex flex-wrap gap-1.5">{m.links.map((l) => <Link key={l.to} to={l.to} onClick={() => setOpen(false)} className="rounded-full border border-brand-400/40 px-3 py-1 text-xs text-brand-200 hover:bg-brand-500/20">{l.label}</Link>)}</div>}
                </div>))}
              {busy && <p className="text-xs text-slate-500">Searching…</p>}<div ref={end} />
            </div>
            <form onSubmit={send} className="flex gap-2 border-t border-white/10 p-3">
              <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Ask or search…" aria-label="Message the assistant" className="field h-10 flex-1" />
              <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="grid h-10 w-10 place-items-center rounded-xl bg-brand-gradient text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
            </form>
          </motion.div>)}
      </AnimatePresence>
    </>
  )
}
