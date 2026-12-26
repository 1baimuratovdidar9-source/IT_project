import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { BrandMark, Icon } from './ui'
import AuthPage from './pages/AuthPage'
import OnboardingPage from './pages/OnboardingPage'
import DashboardPage from './pages/DashboardPage'
import LearnPage from './pages/LearnPage'
import KnowledgePage from './pages/KnowledgePage'
import MistakesPage from './pages/MistakesPage'
import AnalyticsPage from './pages/AnalyticsPage'
import SettingsPage from './pages/SettingsPage'

const NAV_LEARN = [
  { to: '/', label: 'Главная', short: 'Главная', icon: 'home', end: true },
  { to: '/learn', label: 'Обучение', short: 'Обучение', icon: 'learn' },
  { to: '/knowledge', label: 'Карта знаний', short: 'Карта', icon: 'knowledge' },
]

const NAV_ANALYTICS = [
  { to: '/analytics', label: 'Аналитика', short: 'Аналитика', icon: 'analytics' },
  { to: '/mistakes', label: 'Ошибки', short: 'Ошибки', icon: 'mistakes' },
]

function NavItem({ item }) {
  const cls = ({ isActive }) => `nav-item${isActive ? ' active' : ''}`
  return (
    <NavLink to={item.to} end={item.end} className={cls}>
      <Icon name={item.icon} size={19} />
      <span className="nav-text">{item.label}</span>
      <span className="nav-text-short">{item.short}</span>
    </NavLink>
  )
}

function Shell({ children }) {
  const { user, logout, theme, setTheme } = useAuth()
  const location = useLocation()

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark size={38} />
          <div>
            <div className="brand-name">Astra</div>
            <div className="brand-sub">Adaptive Learning</div>
          </div>
        </div>

        <nav className="nav" aria-label="Основная навигация">
          <div className="nav-label">Обучение</div>
          {NAV_LEARN.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
          <div className="nav-label nav-label-second">Аналитика</div>
          {NAV_ANALYTICS.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
        </nav>

        <div className="sidebar-foot">
          <NavLink to="/settings" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
            <Icon name="settings" size={19} />
            <span className="nav-text">Настройки</span>
          </NavLink>
          <button type="button" className="nav-item nav-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
            <span className="nav-text">{theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}</span>
          </button>
          <div className="user-card">
            <div className="avatar">{(user?.name || 'A').slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <div className="user-name">{user?.name}</div>
              <div className="user-role">Ученик</div>
            </div>
            <button type="button" className="icon-btn" onClick={logout} title="Выйти" aria-label="Выйти">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="content" key={location.pathname + location.search}>
          {children}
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

function Protected({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullLoader />
  if (!user) return <Navigate to="/auth" replace state={{ from: location.pathname + location.search }} />
  if (!user.onboarded) return <Navigate to="/onboarding" replace />
  return <Shell>{children}</Shell>
}

function OnboardingRoute() {
  const { user, loading } = useAuth()
  if (loading) return <FullLoader />
  if (!user) return <Navigate to="/auth" replace />
  if (user.onboarded) return <Navigate to="/" replace />
  return <OnboardingPage />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/onboarding" element={<OnboardingRoute />} />
          <Route path="/" element={<Protected><DashboardPage /></Protected>} />
          <Route path="/learn" element={<Protected><LearnPage /></Protected>} />
          <Route path="/knowledge" element={<Protected><KnowledgePage /></Protected>} />
          <Route path="/analytics" element={<Protected><AnalyticsPage /></Protected>} />
          <Route path="/mistakes" element={<Protected><MistakesPage /></Protected>} />
          <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
