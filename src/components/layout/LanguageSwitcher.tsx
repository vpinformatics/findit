import { Languages } from 'lucide-react'
import { useI18n } from '@/contexts/I18nContext'
import { LANGS } from '@/i18n/dictionary'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import type { Lang } from '@/types/db'

export function LanguageSwitcher() {
  const { lang, setLang } = useI18n()
  const { user, profile, refreshProfile } = useAuth()
  const change = async (l: Lang) => {
    setLang(l)
    if (user && profile && profile.preferred_language !== l) {
      await supabase.from('profiles').update({ preferred_language: l }).eq('id', user.id)
      void refreshProfile()
    }
  }
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Language</span>
      <Languages className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400" aria-hidden />
      <select value={lang} onChange={(e) => void change(e.target.value as Lang)}
        className="h-9 cursor-pointer appearance-none rounded-xl border border-white/10 bg-white/[0.05] pl-8 pr-3 text-xs font-medium text-slate-200 backdrop-blur-md hover:bg-white/10 focus:outline-none">
        {LANGS.map((l) => <option key={l.code} value={l.code} className="bg-ink-850">{l.native}</option>)}
      </select>
    </label>
  )
}
