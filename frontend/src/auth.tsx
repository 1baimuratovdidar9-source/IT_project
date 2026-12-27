import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getToken, setToken } from './api'
import { migrateLocalGraphs } from './graph/api'
import { useI18n } from './i18n'
import type { Theme, User } from './types'

const THEME_KEY = 'astra_mvp_theme'

/** Set by the sign-up form, so a new learner goes to the placement check. */
export const JUST_REGISTERED_KEY = 'astra_just_registered_v1'

interface AuthValue {
  user: User | null
  loading: boolean
  theme: Theme
  setTheme: (theme: Theme) => void
  login: (email: string, password: string) => Promise<User>
  register: (name: string, email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  setUser: (user: User) => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useI18n()
  const [user, setUserState] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem(THEME_KEY)
    return stored === 'dark' || stored === 'light' || stored === 'ocean' || stored === 'sunset' ? stored : 'light'
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  const applyUser = useCallback(
    (next: User) => {
      setUserState(next)
      setLang(next.ui_language)
      setThemeState(next.theme)
      void migrateLocalGraphs()
    },
    [setLang],
  )

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!getToken()) {
        setLoading(false)
        return
      }
      try {
        const data = await api<{ user: User }>('/auth/me')
        if (!alive) return
        applyUser(data.user)
      } catch {
        setToken(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [applyUser])

  const acceptSession = useCallback(
    (data: { token: string; user: User }) => {
      setToken(data.token)
      applyUser(data.user)
      return data.user
    },
    [applyUser],
  )

  const login = useCallback(
    async (email: string, password: string) =>
      acceptSession(await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password }, auth: false })),
    [acceptSession],
  )

  const register = useCallback(
    async (name: string, email: string, password: string) =>
      acceptSession(
        await api<{ token: string; user: User }>('/auth/register', {
          method: 'POST',
          body: { name, email, password },
          auth: false,
        }),
      ),
    [acceptSession],
  )

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch {
      // The session may already be gone on the server; local logout is enough.
    }
    setToken(null)
    setUserState(null)
  }, [])

  const setTheme = useCallback(
    (next: Theme) => {
      setThemeState(next)
      if (user) {
        api<{ user: User }>('/me/preferences', { method: 'PATCH', body: { theme: next } })
          .then((data) => setUserState(data.user))
          .catch(() => {})
      }
    },
    [user],
  )

  const value: AuthValue = { user, loading, theme, setTheme, login, register, logout, setUser: applyUser }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
