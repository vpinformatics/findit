import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, ShieldCheck } from 'lucide-react'
import { Button, Modal, Select, Textarea } from '@/components/ui'
import { createClaim } from '@/api/claims'
import { listMyItems } from '@/api/items'
import { fetchMyMatches } from '@/api/matches'
import { useAsync } from '@/hooks/useAsync'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import type { PublicItem } from '@/types/db'

export function ClaimModal({ item, open, onClose, matchId }: { item: PublicItem; open: boolean; onClose: () => void; matchId?: string | null }) {
  const { user } = useAuth()
  const toast = useToast(); const nav = useNavigate()
  const isFoundItem = item.item_type === 'found'
  const mine = useAsync(listMyItems, [user?.id, open], { enabled: open && !!user })
  const matches = useAsync(fetchMyMatches, [user?.id, open], { enabled: open && !!user })
  const [message, setMessage] = useState(''); const [answer, setAnswer] = useState(''); const [extra, setExtra] = useState('')
  const [related, setRelated] = useState(''); const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ message?: string; answer?: string }>({})

  const candidates = (mine.data ?? []).filter((m) => m.item_type !== item.item_type && !['recovered', 'closed'].includes(m.status))
  const linkedMatch = matchId ?? matches.data?.find((m) => (isFoundItem ? m.found_item_id === item.id && m.lost_item_id === related : m.lost_item_id === item.id && m.found_item_id === related))?.id ?? null

  const submit = async () => {
    const errs: typeof errors = {}
    if (message.trim().length < 10) errs.message = 'Please write at least 10 characters.'
    if (item.verification_question && answer.trim().length < 2) errs.answer = 'Answer the verification question.'
    setErrors(errs); if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const answers: Record<string, string> = {}
      if (item.verification_question) answers[item.verification_question] = answer.trim()
      if (extra.trim()) answers['Additional identifying details'] = extra.trim()
      const c = await createClaim({ itemType: item.item_type, itemId: item.id, message, answers, relatedItemId: related || null, matchId: linkedMatch })
      toast.success('Claim sent', 'The reporter will review your answers. You’ll be notified.')
      onClose(); nav(`/claims?c=${c.id}`)
    } catch (e) { toast.error('Could not send your claim', errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={isFoundItem ? 'Claim this item' : 'I found this item'} wide
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>Send claim</Button></>}>
      <div className="space-y-5">
        <div className="flex gap-3 rounded-xl border border-brand-400/25 bg-brand-500/10 p-3.5 text-xs leading-relaxed text-brand-100">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          {isFoundItem ? 'Only claim items that are really yours. The finder will check your answers before approving – your answers are never shown publicly.'
            : 'Tell the owner what you found. They will check your details before any handover is arranged.'}
        </div>
        <Textarea label={isFoundItem ? 'Why is this yours?' : 'Where and how did you find it?'} required value={message} onChange={(e) => setMessage(e.target.value)} error={errors.message}
          placeholder={isFoundItem ? 'Describe when and where you lost it and anything that identifies it' : 'Describe where you found it and where it is now'} />
        {item.verification_question && (
          <Textarea label={item.verification_question} required value={answer} onChange={(e) => setAnswer(e.target.value)} error={errors.answer} className="min-h-[72px]" placeholder="Your private answer"
            hint="Verification question set by the reporter." />)}
        <Textarea label="Other identifying details (private)" value={extra} onChange={(e) => setExtra(e.target.value)} className="min-h-[72px]"
          placeholder="Contents, marks, scratches, serial-number endings… Don’t share passwords or full ID numbers." />
        <p className="flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" />Visible only to you and the reporter. Never share passwords, OTPs or full document numbers.</p>
        {candidates.length > 0 && (
          <Select label={isFoundItem ? 'Link to my lost report (optional)' : 'Link to my found report (optional)'} value={related} onChange={(e) => setRelated(e.target.value)}
            hint="Linking lets FindIt mark both reports as recovered together.">
            <option value="">— none —</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.title} · {c.report_code}</option>)}
          </Select>)}
      </div>
    </Modal>
  )
}
