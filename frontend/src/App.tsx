import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, JUST_REGISTERED_KEY, LIGHT_THEMES, pairedTheme, useAuth } from './auth'
import { I18nProvider, useI18n } from './i18n'
import { BrandMark, Icon, ToastProvider } from './ui'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import LearnPage from './pages/LearnPage'
const LibraryPage = lazy(() => import('./pages/LibraryPage'))
import SessionPage from './pages/SessionPage'
const KnowledgePage = lazy(() => import('./pages/KnowledgePage'))
const PlannerPage = lazy(() => import('./pages/PlannerPage'))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'))
import PlacementPage from './pages/PlacementPage'
import LandingPage from './pages/LandingPage'
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from './pages/PasswordPages'
import { FeedbackPage, PrivacyPage } from './pages/LegalPages'
import AdminFeedbackPage from './pages/AdminFeedbackPage'

const GraphPage = lazy(() => import('./pages/GraphPage'))
const SharedGraphPage = lazy(() => import('./pages/SharedGraphPage'))
import type { MessageKey } from './i18n/ru'

const NAV_LEARN: { to: string; key: MessageKey; icon: string; end?: boolean }[] = [
  { to: '/', key: 'home', icon: 'home', end: true },
  { to: '/learn', key: 'learn', icon: 'learn' },
  { to: '/library', key: 'library', icon: 'folder' },
  { to: '/knowledge', key: 'knowledge', icon: 'knowledge' },
  { to: '/graph', key: 'graphCalc', icon: 'graph' },
]
const NAV_WORK: { to: string; key: MessageKey; icon: string }[] = [
  { to: '/planner', key: 'planner', icon: 'planner' },
  { to: '/analytics', key: 'analytics', icon: 'analytics' },
]

const NAV_ITEM =
  'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[14.5px] font-medium transition duration-150 ' +
  'max-[900px]:w-auto max-[900px]:min-w-[44px] max-[900px]:flex-col max-[900px]:justify-center max-[900px]:gap-1 max-[900px]:px-0 max-[900px]:py-1.5 max-[900px]:text-center max-[900px]:text-[9.5px] max-[900px]:leading-tight max-[360px]:text-[9px]'
const NAV_ACTIVE =
  'border-border bg-panel-2 text-text shadow-[inset_2px_0_0_var(--accent)] [&_svg]:text-accent-text max-[900px]:shadow-none'
const NAV_IDLE = 'border-transparent text-text-2 hover:bg-panel hover:text-text'
const NAV_LABEL = 'max-[900px]:whitespace-normal max-[900px]:[overflow-wrap:anywhere]'

function Shell({ children }: { children?: ReactNode }) {
  const { user, logout, theme, setTheme } = useAuth()
  const { t } = useI18n()
  const nextTheme = pairedTheme(theme)
  const THEME_LABEL = {
    light: 'setLight',
    dark: 'setDark',
    ocean: 'setOcean',
    sunset: 'setSunset',
    indigo: 'setIndigo',
    indigoLight: 'setIndigoLight',
  } as const

  return (
    <div className="grid min-h-screen grid-cols-[236px_minmax(0,1fr)] max-[900px]:block">
      <a className="skip-link" href="#main-content">
        {t('skipToContent')}
      </a>
      {/* Phone header: the work links are off the bottom bar, so keep them one tap away. */}
      <header className="sticky top-0 z-50 hidden items-center justify-between gap-2 border-b border-border bg-bg-soft/90 px-4 py-2 backdrop-blur-lg max-[900px]:flex">
        <NavLink to="/" end className="flex min-h-[44px] items-center gap-2 rounded-lg">
          <BrandMark size={26} />
          <span className="font-display text-[16px] leading-none font-extrabold tracking-[-0.02em]">Astra</span>
        </NavLink>
        <nav className="flex items-center gap-1" aria-label={t('workSection')}>
          {NAV_WORK.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                'flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition duration-150 ' +
                (isActive ? 'border-border bg-panel-2 text-text [&_svg]:text-accent-text' : 'border-transparent text-text-2 active:bg-panel')
              }
            >
              <Icon name={item.icon} size={16} className="shrink-0" />
              {t(item.key)}
            </NavLink>
          ))}
        </nav>
      </header>
      <aside
        className={
          'sticky top-0 flex h-screen flex-col gap-5 border-r border-border bg-bg-soft px-3.5 pt-5 pb-3.5 ' +
          'max-[900px]:fixed max-[900px]:inset-x-0 max-[900px]:top-auto max-[900px]:bottom-0 max-[900px]:z-60 max-[900px]:h-auto max-[900px]:flex-row max-[900px]:items-center max-[900px]:gap-1 ' +
          'max-[900px]:border-r-0 max-[900px]:border-t max-[900px]:bg-bg-soft/90 max-[900px]:px-1.5 max-[900px]:pt-1.5 max-[900px]:pb-[calc(6px+env(safe-area-inset-bottom))] max-[900px]:backdrop-blur-lg'
        }
      >
        <div className="flex items-center gap-3 px-2 max-[900px]:hidden">
          <BrandMark size={38} />
          <div>
            <div className="font-display text-[19px] leading-none font-extrabold tracking-[-0.02em]">Astra</div>
            <div className="mt-0.5 text-[10px] tracking-[0.07em] text-muted uppercase">Learning Intelligence</div>
          </div>
        </div>

        <nav className="flex flex-col gap-[3px] max-[900px]:min-w-0 max-[900px]:flex-1 max-[900px]:flex-row max-[900px]:justify-around max-[900px]:gap-0.5" aria-label="Main navigation">
          <div className="px-3 pt-2 pb-1.5 text-[10.5px] font-bold tracking-[0.13em] text-muted uppercase max-[900px]:hidden">{t('learnSection')}</div>
          {NAV_LEARN.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `${NAV_ITEM} ${isActive ? NAV_ACTIVE : NAV_IDLE}`}>
              <Icon name={item.icon} size={19} className="shrink-0" />
              <span className={NAV_LABEL}>{t(item.key)}</span>
            </NavLink>
          ))}
          <div className="mt-2.5 px-3 pt-2 pb-1.5 text-[10.5px] font-bold tracking-[0.13em] text-muted uppercase max-[900px]:hidden">{t('workSection')}</div>
          {NAV_WORK.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `${NAV_ITEM} max-[900px]:hidden ${isActive ? NAV_ACTIVE : NAV_IDLE}`}>
              <Icon name={item.icon} size={19} className="shrink-0" />
              <span className="max-[900px]:w-full max-[900px]:truncate">{t(item.key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-[3px] max-[900px]:m-0 max-[900px]:flex-row">
          <NavLink to="/settings" className={({ isActive }) => `${NAV_ITEM} ${isActive ? NAV_ACTIVE : NAV_IDLE}`}>
            <Icon name="settings" size={19} className="shrink-0" />
            <span className={NAV_LABEL}>{t('settings')}</span>
          </NavLink>
          <button
            type="button"
            className={`${NAV_ITEM} cursor-pointer ${NAV_IDLE} max-[900px]:hidden`}
            onClick={() => setTheme(nextTheme)}
          >
            <Icon name={LIGHT_THEMES.includes(nextTheme) ? 'sun' : 'moon'} size={19} className="shrink-0" />
            <span>{t(THEME_LABEL[nextTheme])}</span>
          </button>
          <div className="mt-2.5 flex items-center gap-2.5 border-t border-border px-2 pt-3 pb-1 max-[900px]:hidden">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-[#8fe0c2] text-[15px] font-extrabold text-accent-ink">
              {(user?.name || 'A').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{user?.name}</div>
              <div className="truncate text-[11.5px] text-muted">{t('student')}</div>
            </div>
            <button type="button" className="icon-btn" onClick={() => void logout()} title={t('logout')} aria-label={t('logout')}>
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 focus:outline-none" id="main-content" tabIndex={-1}>
        <div className="mx-auto w-full max-w-[1220px] px-8 pt-7 pb-16 max-[900px]:px-4 max-[900px]:pt-5 max-[900px]:pb-28">
          <Suspense fallback={<FullLoader />}>{children ?? <Outlet />}</Suspense>
        </div>
      </main>
    </div>
  )
}

function FullLoader() {
  return (
    <div className="grid min-h-screen place-items-center">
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

/** Guests see the public main page at /; signed-in users see their Dashboard. */
function HomeRoute() {
  const { user, loading } = useAuth()
  if (loading) return <FullLoader />
  if (!user) return <LandingPage />
  return (
    <Shell>
      <DashboardPage />
    </Shell>
  )
}

function AuthRoute() {
  const { user, loading } = useAuth()
  if (loading) return <FullLoader />
  if (user) {
    let to = '/'
    try {
      // The placement page clears this flag when it opens.
      if (sessionStorage.getItem(JUST_REGISTERED_KEY)) to = '/placement'
    } catch {
      /* ignore */
    }
    return <Navigate to={to} replace />
  }
  return <AuthPage />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthRoute />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/feedback" element={<FeedbackPage />} />
      <Route path="/admin/feedback" element={<AdminFeedbackPage />} />
      <Route
        path="/g/:token"
        element={
          <Suspense fallback={<FullLoader />}>
            <SharedGraphPage />
          </Suspense>
        }
      />
      <Route path="/" element={<HomeRoute />} />
      <Route element={<Protected />}>
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/session" element={<SessionPage />} />
        <Route path="/placement" element={<PlacementPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/knowledge" element={<KnowledgePage />} />
        <Route
          path="/graph"
          element={
            <Suspense fallback={<FullLoader />}>
              <GraphPage />
            </Suspense>
          }
        />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/integrations" element={<IntegrationsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </BrowserRouter>
  )
}
