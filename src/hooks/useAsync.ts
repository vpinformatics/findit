import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { errorMessage } from '@/lib/supabase'

export interface AsyncState<T> { data: T | undefined; error: string | null; loading: boolean; reload: () => Promise<void>; setData: (d: T | undefined) => void }

/** Minimal data-loading hook: ignores stale responses, exposes reload(). */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, opts: { enabled?: boolean } = {}): AsyncState<T> {
  const { enabled = true } = opts
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled)
  const ticket = useRef(0)
  const fnRef = useRef(fn); fnRef.current = fn

  const run = useCallback(async () => {
    const id = ++ticket.current
    setLoading(true)
    try {
      const r = await fnRef.current()
      if (id === ticket.current) { setData(r); setError(null) }
    } catch (e) {
      if (id === ticket.current) setError(errorMessage(e))
    } finally {
      if (id === ticket.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!enabled) { setLoading(false); return }
    void run()
    return () => { ticket.current++ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])

  return { data, error, loading, reload: run, setData }
}
