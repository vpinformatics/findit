import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Download, Printer } from 'lucide-react'
import { Button, Modal } from '@/components/ui'
import { LogoMark } from '@/components/Logo'

/** QR poster linking to a report – print it for a notice board or share it digitally. */
export function QrModal({ open, onClose, url, title, code, type }: { open: boolean; onClose: () => void; url: string; title: string; code: string; type: 'lost' | 'found' }) {
  const [src, setSrc] = useState('')
  useEffect(() => { if (open) QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: '#0a1020', light: '#ffffff' } }).then(setSrc).catch(() => setSrc('')) }, [open, url])
  return (
    <Modal open={open} onClose={onClose} title="QR code for this report"
      footer={<>
        <a href={src} download={`findit-${code}.png`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-4 text-sm font-medium text-slate-100 hover:bg-white/10"><Download className="h-4 w-4" />Download PNG</a>
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" />Print poster</Button></>}>
      <div className="print-area mx-auto flex max-w-xs flex-col items-center rounded-2xl bg-white p-6 text-center text-ink-900">
        <div className="mb-2 flex items-center gap-2"><LogoMark className="h-8 w-8" /><span className="font-display text-lg font-bold">FindIt</span></div>
        <p className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: type === 'lost' ? '#d92d4b' : '#0b9a6c' }}>{type === 'lost' ? 'Lost item' : 'Found item'}</p>
        <p className="mt-1 text-lg font-semibold leading-tight">{title}</p>
        {src ? <img src={src} alt={`QR code for report ${code}`} className="my-3 h-52 w-52" /> : <div className="my-3 h-52 w-52 animate-pulse rounded bg-slate-200" />}
        <p className="font-mono text-sm font-bold tracking-wider">{code}</p>
        <p className="mt-1 text-[11px] text-slate-500">Scan to view this report or contact the reporter safely via FindIt.</p>
      </div>
    </Modal>
  )
}
