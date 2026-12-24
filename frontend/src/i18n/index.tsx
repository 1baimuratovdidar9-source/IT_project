import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Lang } from '../types'
import { en } from './en'
import { kk } from './kk'
import { ru, type MessageKey } from './ru'

const DICTS: Record<Lang, Record<MessageKey, string>> = { ru, en, kk }
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  { code: 'kk', label: 'Қазақша' },
]
const LOCALES: Record<Lang, string> = { ru: 'ru-RU', en: 'en-US', kk: 'kk-KZ' }
const STORAGE_KEY = 'axiom_ui_lang'

interface I18nValue {
  lang: Lang
  locale: string
  setLang: (lang: Lang) => void
  t: (key: MessageKey, params?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored === 'en' || stored === 'kk' || stored === 'ru' ? stored : 'ru'
  })

  const setLang = useCallback((value: Lang) => {
    setLangState(value)
    localStorage.setItem(STORAGE_KEY, value)
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) => {
      let text = DICTS[lang][key] ?? DICTS.ru[key] ?? key
      if (params) {
        for (const [name, value] of Object.entries(params)) {
          text = text.replaceAll(`{${name}}`, String(value))
        }
      }
      return text
    },
    [lang],
  )

  const value = useMemo(() => ({ lang, locale: LOCALES[lang], setLang, t }), [lang, setLang, t])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last > 1 && last < 5) return few
  if (last === 1) return one
  return many
}
