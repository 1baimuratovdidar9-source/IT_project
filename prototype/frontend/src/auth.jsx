import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, getToken, setToken } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [theme, setThemeState] = useState(() => localStorage.getItem('axiom_theme') || 'dark')

  const applyTheme = useCallback((value) => {
    if (value === 'dark' || value === 'light') {
      setThemeState(value)
      localStorage.setItem('axiom_theme', value)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!getToken()) {
        setLoading(false)
        return
      }
      try {
        const data = await api('/me')
        if (!alive) return
        setUser(data.user)
        applyTheme(data.user.theme)
      } catch {
        setToken(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [applyTheme])

  const acceptSession = useCallback(
    (data) => {
      setToken(data.token)
      setUser(data.user)
      applyTheme(data.user.theme)
      return data.user
    },
    [applyTheme],
  )

  const login = useCallback(
    async (email, password) => acceptSession(await api('/auth/login', { method: 'POST', body: { email, password }, auth: false })),
    [acceptSession],
  )

  const register = useCallback(
    async (name, email, password) =>
      acceptSession(await api('/auth/register', { method: 'POST', body: { name, email, password }, auth: false })),
    [acceptSession],
  )

  const loginDemo = useCallback(
    async () => acceptSession(await api('/auth/demo', { method: 'POST', auth: false })),
    [acceptSession],
  )

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])

  const updateProfile = useCallback(async (patch) => {
    const data = await api('/me', { method: 'PATCH', body: patch })
    setUser(data.user)
    if (patch.theme) applyTheme(data.user.theme)
    return data.user
  }, [applyTheme])

  const setTheme = useCallback(
    (value) => {
      applyTheme(value)
      if (user) {
        api('/me', { method: 'PATCH', body: { theme: value } })
          .then((data) => setUser(data.user))
          .catch(() => {})
      }
    },
    [applyTheme, user],
  )

  const value = { user, loading, theme, setTheme, login, register, loginDemo, logout, updateProfile, setUser, applyTheme }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
