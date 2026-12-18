import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Lang } from '@/types/db'
import { translate } from '@/i18n/dictionary'

interface I18nValue { lang: Lang; setLang: (l: Lang) => void; t: (key: string) => string }
const I18nContext = createContext<I18nValue | null>(null)
const STORAGE_KEY = 'findit.lang'

function initialLang(): Lang {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  return saved === 'hi' || saved === 'gu' || saved === 'en' ? saved : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)
  const setLang = useCallback((l: Lang) => { setLangState(l); localStorage.setItem(STORAGE_KEY, l) }, [])
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const value = useMemo<I18nValue>(() => ({ lang, setLang, t: (k) => translate(lang, k) }), [lang, setLang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const v = useContext(I18nContext)
  if (!v) throw new Error('useI18n must be used inside <I18nProvider>')
  return v
}
