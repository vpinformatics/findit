import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { fetchCatalog } from '@/api/catalog'
import { useAsync } from '@/hooks/useAsync'
import { DEFAULT_CITY } from '@/lib/config'
import { useI18n } from './I18nContext'
import type { Category, City, Locality } from '@/types/db'

interface CatalogValue {
  city: City
  categories: Category[]
  localities: Locality[]
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  categoryLabel: (slug: string) => string
  getCategory: (slug: string) => Category | undefined
}
const CatalogContext = createContext<CatalogValue | null>(null)

const FALLBACK_CITY: City = { id: '', slug: DEFAULT_CITY.slug, name: DEFAULT_CITY.name, center_lat: DEFAULT_CITY.center[0], center_lng: DEFAULT_CITY.center[1], default_zoom: DEFAULT_CITY.zoom }

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n()
  const { data, loading, error, reload } = useAsync(() => fetchCatalog(DEFAULT_CITY.slug), [])
  const value = useMemo<CatalogValue>(() => {
    const categories = (data?.categories ?? []).filter((c) => c.is_active)
    const all = data?.categories ?? []
    const label = (slug: string) => {
      const c = all.find((x) => x.slug === slug)
      if (!c) return slug.replace(/_/g, ' ')
      return (lang === 'hi' && c.label_hi) || (lang === 'gu' && c.label_gu) || c.label
    }
    return { city: data?.city ?? FALLBACK_CITY, categories, localities: data?.localities ?? [], loading, error, reload, categoryLabel: label, getCategory: (s) => all.find((c) => c.slug === s) }
  }, [data, loading, error, reload, lang])
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const v = useContext(CatalogContext)
  if (!v) throw new Error('useCatalog must be used inside <CatalogProvider>')
  return v
}
