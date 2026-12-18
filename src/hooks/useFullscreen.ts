import { useCallback, useEffect, useState, type RefObject } from 'react'

/** Fullscreen API with a CSS fallback for browsers that lack it (older iOS Safari). */
export function useFullscreen(ref: RefObject<HTMLElement>) {
  const [active, setActive] = useState(false)
  useEffect(() => {
    const onChange = () => setActive(document.fullscreenElement === ref.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [ref])

  const toggle = useCallback(async () => {
    const el = ref.current; if (!el) return
    const supported = typeof el.requestFullscreen === 'function'
    if (!supported) { el.classList.toggle('map-fullscreen-fallback'); setActive(el.classList.contains('map-fullscreen-fallback')); return }
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await el.requestFullscreen()
    } catch { el.classList.toggle('map-fullscreen-fallback'); setActive(el.classList.contains('map-fullscreen-fallback')) }
  }, [ref])
  return { active, toggle }
}
