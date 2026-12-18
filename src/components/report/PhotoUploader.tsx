import { useCallback, useRef, useState } from 'react'
import { ImagePlus, Loader2, Star, X } from 'lucide-react'
import { MAX_PHOTOS } from '@/lib/config'
import { prepareImage, type PreparedImage } from '@/lib/image'
import { cn } from '@/lib/utils'

export type PhotoEntry =
  | { id: string; kind: 'existing'; url: string }
  | { id: string; kind: 'new'; prepared: PreparedImage }

export const photoSrc = (p: PhotoEntry) => (p.kind === 'existing' ? p.url : p.prepared.previewUrl)

interface Props { photos: PhotoEntry[]; onChange: (p: PhotoEntry[]) => void; onAdded?: (added: PhotoEntry[]) => void; disabled?: boolean; hint?: string }

export function PhotoUploader({ photos, onChange, onAdded, disabled, hint }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [drag, setDrag] = useState(false)

  const add = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (!list.length) { setErrors(['Please choose image files (JPEG, PNG or WebP).']); return }
    const room = MAX_PHOTOS - photos.length
    const errs: string[] = []
    if (list.length > room) errs.push(`You can attach up to ${MAX_PHOTOS} photos – extra files were skipped.`)
    setBusy(true)
    const added: PhotoEntry[] = []
    for (const f of list.slice(0, Math.max(0, room))) {
      try { added.push({ id: crypto.randomUUID(), kind: 'new', prepared: await prepareImage(f) }) }
      catch (e) { errs.push(e instanceof Error ? e.message : 'Could not read that image.') }
    }
    setBusy(false); setErrors(errs)
    if (added.length) { onChange([...photos, ...added]); onAdded?.(added) }
  }, [photos, onChange, onAdded])

  const remove = (id: string) => {
    const p = photos.find((x) => x.id === id)
    if (p?.kind === 'new') URL.revokeObjectURL(p.prepared.previewUrl)
    onChange(photos.filter((x) => x.id !== id))
  }
  const makeCover = (id: string) => { const p = photos.find((x) => x.id === id); if (p) onChange([p, ...photos.filter((x) => x.id !== id)]) }

  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!disabled) void add(e.dataTransfer.files) }}
        className={cn('rounded-2xl border border-dashed p-4 transition', drag ? 'border-brand-400 bg-brand-500/10' : 'border-white/15 bg-white/[0.03]')}>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {photos.map((p, i) => (
            <div key={p.id} className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-ink-800">
              <img src={photoSrc(p)} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-ink-950/75 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur">Cover</span>}
              <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-ink-950/80 via-transparent p-1.5 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
                {i > 0 ? <button type="button" onClick={() => makeCover(p.id)} aria-label="Make cover photo" className="rounded-md bg-white/15 p-1 text-white backdrop-blur hover:bg-white/30"><Star className="h-3.5 w-3.5" /></button> : <span />}
                <button type="button" onClick={() => remove(p.id)} aria-label={`Remove photo ${i + 1}`} className="rounded-md bg-lost-500/80 p-1 text-white hover:bg-lost-500"><X className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()}
              className="grid aspect-square place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-brand-400/50 hover:bg-brand-500/10 hover:text-white disabled:opacity-50">
              <span className="flex flex-col items-center gap-1 text-xs">{busy ? <Loader2 className="h-6 w-6 animate-spin text-brand-400" /> : <ImagePlus className="h-6 w-6" />}{busy ? 'Optimising…' : 'Add photo'}</span>
            </button>)}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" aria-label="Upload photographs"
          onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = '' }} />
        <p className="mt-3 text-xs text-slate-500">{hint ?? `Up to ${MAX_PHOTOS} photos. Drag & drop or tap to add. Images are resized on your device before upload.`}</p>
      </div>
      {errors.map((e) => <p key={e} role="alert" className="mt-2 text-xs text-lost-400">{e}</p>)}
    </div>
  )
}
