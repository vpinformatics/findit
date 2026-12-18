import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

export type LocationStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable' | 'timeout'
interface LocationValue {
  status: LocationStatus
  coords: [number, number] | null
  accuracy: number | null
  /** Explicitly asks the browser for permission – never called automatically. */
  request: () => Promise<[number, number] | null>
  clear: () => void
}
const LocationContext = createContext<LocationValue | null>(null)

/**
 * The user's position stays in memory on this device only: it is never persisted, never sent to
 * Supabase and never shown on the public map. It is used for distance calculations and "nearby" sorting.
 */
export function LocationProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LocationStatus>('idle')
  const [coords, setCoords] = useState<[number, number] | null>(null)
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const pending = useRef<Promise<[number, number] | null> | null>(null)

  useEffect(() => {   // reflect an existing browser decision without triggering a prompt
    if (!('permissions' in navigator)) return
    navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((p) => {
      if (p.state === 'denied') setStatus('denied')
      p.onchange = () => { if (p.state === 'denied') setStatus('denied') }
    }).catch(() => undefined)
  }, [])

  const request = useCallback((): Promise<[number, number] | null> => {
    if (pending.current) return pending.current
    if (!('geolocation' in navigator)) { setStatus('unavailable'); return Promise.resolve(null) }
    setStatus('requesting')
    pending.current = new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const c: [number, number] = [pos.coords.latitude, pos.coords.longitude]
          setCoords(c); setAccuracy(pos.coords.accuracy); setStatus('granted'); resolve(c)
        },
        (err) => { setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable'); resolve(null) },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      )
    }).finally(() => { pending.current = null }) as Promise<[number, number] | null>
    return pending.current
  }, [])

  const clear = useCallback(() => { setCoords(null); setAccuracy(null); setStatus('idle') }, [])
  const value = useMemo(() => ({ status, coords, accuracy, request, clear }), [status, coords, accuracy, request, clear])
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>
}

export function useLocation() {
  const v = useContext(LocationContext)
  if (!v) throw new Error('useLocation must be used inside <LocationProvider>')
  return v
}

export const LOCATION_MESSAGES: Record<LocationStatus, string> = {
  idle: '',
  requesting: 'Waiting for your browser’s permission…',
  granted: '',
  denied: 'Location access is blocked. Allow it in your browser’s site settings to see distances, or search a locality instead.',
  unavailable: 'Your location is unavailable on this device. You can still search by locality.',
  timeout: 'Finding your location took too long. Please try again.',
}
