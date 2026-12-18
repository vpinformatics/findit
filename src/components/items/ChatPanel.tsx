import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Send } from 'lucide-react'
import { fetchMessages, markMessagesRead, sendMessage } from '@/api/claims'
import { useAsync } from '@/hooks/useAsync'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import { cn, timeAgo } from '@/lib/utils'

export function ChatPanel({ claimId, userId, otherName, disabled, reference }: { claimId: string; userId: string; otherName: string; disabled?: boolean; reference: string }) {
  const toast = useToast()
  const { data, loading, reload } = useAsync(() => fetchMessages(claimId), [claimId])
  useLiveRefresh(reload, { table: 'messages', filter: `claim_id=eq.${claimId}`, pollMs: 8000 })
  const [text, setText] = useState(''); const [sending, setSending] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const msgs = data ?? []
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])
  useEffect(() => { if (msgs.some((m) => m.receiver_id === userId && !m.is_read)) void markMessagesRead(claimId, userId) }, [msgs, claimId, userId])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    setSending(true)
    try { await sendMessage(claimId, userId, text); setText(''); await reload() } catch (err) { toast.error('Message not sent', errorMessage(err)) } finally { setSending(false) }
  }
  return (
    <div className="flex h-[380px] flex-col overflow-hidden rounded-xl border border-white/10 bg-ink-950/40">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs"><span className="font-medium text-white">Chat with {otherName}</span><span className="font-mono text-slate-500">{reference}</span></div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {loading && !data && <div className="grid h-full place-items-center"><Loader2 className="h-5 w-5 animate-spin text-brand-400" /></div>}
        {!loading && msgs.length === 0 && <p className="grid h-full place-items-center text-center text-sm text-slate-500">No messages yet.<br />Say hello and agree a safe public place to meet.</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === userId
          return (
            <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm', mine ? 'rounded-br-md bg-brand-gradient text-white' : 'rounded-bl-md border border-white/10 bg-white/[0.07] text-slate-100')}>
                <p className="whitespace-pre-wrap break-words">{m.message}</p><p className={cn('mt-0.5 text-[10px]', mine ? 'text-white/70' : 'text-slate-500')}>{timeAgo(m.created_at)}</p></div>
            </div>)
        })}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-white/10 p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={disabled || sending} maxLength={2000} aria-label="Message" placeholder={disabled ? 'This claim is closed' : 'Write a message…'} className="field h-10 flex-1" />
        <button type="submit" disabled={disabled || sending || !text.trim()} aria-label="Send" className="grid h-10 w-10 place-items-center rounded-xl bg-brand-gradient text-white disabled:opacity-40">{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
      </form>
    </div>
  )
}
