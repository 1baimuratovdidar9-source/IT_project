import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { I18nProvider, useI18n } from './i18n'
import { BrandMark, Icon } from './ui'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import LearnPage from './pages/LearnPage'
import KnowledgePage from './pages/KnowledgePage'
import PlannerPage from './pages/PlannerPage'
import AnalyticsPage from './pages/AnalyticsPage'
import SettingsPage from './pages/SettingsPage'
import type { MessageKey } from './i18n/ru'

const NAV_LEARN: { to: string; key: MessageKey; icon: string; end?: boolean }[] = [
  { to: '/', key: 'home', icon: 'home', end: true },
  { to: '/learn', key: 'learn', icon: 'learn' },
  { to: '/knowledge', key: 'knowledge', icon: 'knowledge' },
]
const NAV_WORK: { to: string; key: MessageKey; icon: string }[] = [
  { to: '/planner', key: 'planner', icon: 'planner' },
  { to: '/analytics', key: 'analytics', icon: 'analytics' },
]

function Shell() {
  const { user, logout, theme, setTheme } = useAuth()
  const { t } = useI18n()

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        {t('skipToContent')}
      </a>
      <aside className="sidebar">
        <div className="brand">
          <BrandMark size={38} />
          <div>
            <div className="brand-name">Astra</div>
            <div className="brand-sub">Learning Intelligence</div>
          </div>
        </div>

        <nav className="nav" aria-label="Main navigation">
          <div className="nav-label">{t('learnSection')}</div>
          {NAV_LEARN.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon name={item.icon} size={19} />
              <span className="nav-text">{t(item.key)}</span>
            </NavLink>
          ))}
          <div className="nav-label nav-label-second">{t('workSection')}</div>
          {NAV_WORK.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon name={item.icon} size={19} />
              <span className="nav-text">{t(item.key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <NavLink to="/settings" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
            <Icon name="settings" size={19} />
            <span className="nav-text">{t('settings')}</span>
          </NavLink>
          <button type="button" className="nav-item nav-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
            <span className="nav-text">{theme === 'dark' ? t('themeLight') : t('themeDark')}</span>
          </button>
          <div className="user-card">
            <div className="avatar">{(user?.name || 'A').slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <div className="user-name">{user?.name}</div>
              <div className="user-role">{t('student')}</div>
            </div>
            <button type="button" className="icon-btn" onClick={() => void logout()} title={t('logout')} aria-label={t('logout')}>
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main" id="main-content" tabIndex={-1}>
        <div className="content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

function FullLoader() {
  return (
    <div className="full-loader">
      <span className="spinner" />
    </div>
  )
}

function Protected() {
  const { user, loading } = useAuth()
  if (loading) return <FullLoader />
  if (!user) return <Navigate to="/auth" replace />
  return <Shell />
}

function AuthRoute() {
  const { user, loading } = useAuth()
  if (loading) return <FullLoader />
  if (user) return <Navigate to="/" replace />
  return <AuthPage />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthRoute />} />
      <Route element={<Protected />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/knowledge" element={<KnowledgePage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  )
}
