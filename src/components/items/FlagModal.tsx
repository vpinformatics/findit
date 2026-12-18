import { useState } from 'react'
import { Button, Modal, Select, Textarea } from '@/components/ui'
import { submitFlag } from '@/api/claims'
import { useToast } from '@/contexts/ToastContext'
import { errorMessage } from '@/lib/supabase'
import type { ItemType } from '@/types/db'

const REASONS = ['Looks like spam or a fake report', 'Inappropriate or offensive content', 'Contains personal or sensitive information', 'Duplicate report', 'Other']

export function FlagModal({ open, onClose, itemType, itemId }: { open: boolean; onClose: () => void; itemType: ItemType; itemId: string }) {
  const toast = useToast()
  const [reason, setReason] = useState(REASONS[0]); const [details, setDetails] = useState(''); const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try { await submitFlag(itemType, itemId, `${reason}${details.trim() ? ` – ${details.trim()}` : ''}`.slice(0, 500)); toast.success('Thanks – our moderators will review this report.'); onClose() }
    catch (e) { toast.error('Could not submit', /duplicate|already|unique/i.test(errorMessage(e)) ? 'You have already reported this listing.' : errorMessage(e)) }
    finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title="Report this listing" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} onClick={send}>Submit report</Button></>}>
      <div className="space-y-4">
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
        <Textarea label="Details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={300} className="min-h-[80px]" />
      </div>
    </Modal>
  )
}
