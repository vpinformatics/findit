import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { POLL_INTERVAL_MS } from '@/lib/config'

interface Opts { table: string; filter?: string; enabled?: boolean; pollMs?: number }

/**
 * Keeps a view fresh: subscribes to Supabase Realtime (postgres_changes) and also polls while the
 * tab is visible, so data still updates if Realtime is unavailable (e.g. blocked websockets).
 */
export function useLiveRefresh(reload: () => void | Promise<void>, { table, filter, enabled = true, pollMs = POLL_INTERVAL_MS }: Opts) {
  const ref = useRef(reload); ref.current = reload

  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const kick = () => { clearTimeout(timer); timer = setTimeout(() => void ref.current(), 400) }

    const channel = supabase
      .channel(`live:${table}:${filter ?? 'all'}:${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, kick)
      .subscribe()

    const poll = setInterval(() => { if (document.visibilityState === 'visible') void ref.current() }, pollMs)
    const onVisible = () => { if (document.visibilityState === 'visible') kick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer); clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [table, filter, enabled, pollMs])
}
