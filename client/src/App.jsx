import { useEffect, useRef, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import TopBar from './components/TopBar'
import Sidebar from './components/Sidebar'
import {
  api,
  exitDemoMode,
  getEvents,
  getMenu,
  getRooms,
  getReservations,
  getTables,
  getVenue,
  isDemoMode,
} from './api'
import Login from './pages/Login'
import Register from './pages/Register'
import Landing from './pages/Landing'
import Dashboard from './pages/management/Dashboard'
import ReservationsPage from './pages/management/Reservations'
import MenuPage from './pages/management/Menu'
import EventsPage from './pages/management/Events'
import WebsiteStudio from './pages/management/WebsiteStudio'
import FloorPlan from './pages/management/FloorPlan'
import SettingsPage from './pages/management/Settings'
import PublicPreview from './pages/public/Home'
import { LanguageProvider } from './context/LanguageContext'
import { useLanguage } from './context/useLanguage'
import { useWalkInPolling } from './hooks/useWalkInPolling'

const THEME_STORAGE_KEY = 'barman-panel-theme'
const MODULES_STORAGE_KEY = 'barman-modules'
const themes = ['slate-amber', 'light-nordic', 'midnight-emerald']
const demoUser = { id: 'demo', name: 'Demo Ravintoloitsija', email: 'demo@barman.fi' }
const defaultModules = {
  events: true,
  floorPlan: true,
  walkIn: true,
  bookingDuration: 120,
}

function getSavedTheme() {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    return themes.includes(savedTheme) ? savedTheme : 'slate-amber'
  } catch (error) {
    console.error('Unable to read the saved panel theme.', error)
    return 'slate-amber'
  }
}

function getSavedModules() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(MODULES_STORAGE_KEY) || '{}')
    return {
      events: typeof saved.events === 'boolean' ? saved.events : defaultModules.events,
      floorPlan: typeof saved.floorPlan === 'boolean' ? saved.floorPlan : defaultModules.floorPlan,
      walkIn: typeof saved.walkIn === 'boolean' ? saved.walkIn : defaultModules.walkIn,
      bookingDuration: [90, 120, 150].includes(saved.bookingDuration)
        ? saved.bookingDuration
        : defaultModules.bookingDuration,
    }
  } catch (error) {
    console.error('Unable to read saved module preferences.', error)
    return defaultModules
  }
}

function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const initialPath = useRef(location.pathname).current
  const authEpochRef = useRef(0)
  const { t, language } = useLanguage()

  const [theme, setTheme] = useState(getSavedTheme)
  const [modules, setModules] = useState(getSavedModules)
  const [reservations, setReservations] = useState([])
  const [tables, setTables] = useState([])
  const [rooms, setRooms] = useState([])
  const [menu, setMenu] = useState([])
  const [events, setEvents] = useState([])
  const [venue, setVenue] = useState(null)
  const [user, setUser] = useState(() => isDemoMode() ? demoUser : null)
  const [authStatus, setAuthStatus] = useState(() => isDemoMode() ? 'authenticated' : 'loading')
  const [authError, setAuthError] = useState('')
  const [workspaceError, setWorkspaceError] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [logoutPending, setLogoutPending] = useState(false)
  const [demoExit, setDemoExit] = useState(null)
  const [trialClock, setTrialClock] = useState(Date.now())
  const { count: walkInReadyCount, error: walkInAvailabilityError, refresh: refreshWalkInAvailability } = useWalkInPolling(
    modules.walkIn && venue ? venue.id : null,
    modules.bookingDuration,
  )

  useEffect(() => {
    if (!venue?.trialEndsAt) return undefined
    const timer = window.setInterval(() => setTrialClock(Date.now()), 60 * 1000)
    return () => window.clearInterval(timer)
  }, [venue?.trialEndsAt])

  useEffect(() => {
    document.documentElement.dataset.panelTheme = theme
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch (error) {
      console.error('Unable to save the panel theme.', error)
    }
  }, [theme])

  useEffect(() => {
    try {
      window.localStorage.setItem(MODULES_STORAGE_KEY, JSON.stringify(modules))
    } catch (error) {
      console.error('Unable to save module preferences.', error)
    }
  }, [modules])

  function applySession(session) {
    authEpochRef.current += 1
    setDemoExit(null)
    setUser(session.user)
    setAuthStatus('authenticated')
    setAuthError('')
    setWorkspaceError('')
  }

  async function retryWorkspace() {
    try {
      await loadWorkspace()
    } catch (error) {
      console.error('Unable to reload venue data.', error)
    }
  }

  async function loadWorkspace() {
    setWorkspaceError('')
    try {
      const [venueData, reservationData, tableData, roomData, menuData, eventData] = await Promise.all([
        getVenue(),
        getReservations(),
        getTables(),
        getRooms(),
        getMenu(),
        getEvents(),
      ])
      setVenue(venueData.venue)
      setReservations(reservationData.reservations)
      setTables(tableData.tables)
      setRooms(roomData.rooms)
      setMenu(menuData.menuItems)
      setEvents(eventData.events)
    } catch (error) {
      setWorkspaceError(error.message)
      throw error
    }
  }

  useEffect(() => {
    let active = true
    if (initialPath === '/demo' || isDemoMode()) {
      return () => {
        active = false
      }
    }
    const requestEpoch = authEpochRef.current
    api.get('/auth/me')
      .then((session) => {
        if (!active || requestEpoch !== authEpochRef.current) return
        if (isDemoMode()) {
          setUser(demoUser)
          setAuthStatus('authenticated')
          return
        }
        setUser(session.user)
        setAuthStatus('authenticated')
        setAuthError('')
      })
      .catch((error) => {
        if (!active || requestEpoch !== authEpochRef.current) return
        if (isDemoMode()) {
          setUser(demoUser)
          setAuthStatus('authenticated')
          return
        }
        setUser(null)
        setVenue(null)
        setReservations([])
        setTables([])
        setRooms([])
        setMenu([])
        setEvents([])
        if (error.status === 401) {
          setAuthStatus('unauthenticated')
          return
        }
        setAuthError(error.message)
        setAuthStatus('error')
      })
    return () => {
      active = false
    }
  }, [initialPath])

  useEffect(() => {
    if (authStatus !== 'authenticated' || !user?.id) return undefined
    let active = true
    Promise.all([getVenue(), getReservations(), getTables(), getRooms(), getMenu(), getEvents()])
      .then(([venueData, reservationData, tableData, roomData, menuData, eventData]) => {
        if (!active) return
        setVenue(venueData.venue)
        setReservations(reservationData.reservations)
        setTables(tableData.tables)
        setRooms(roomData.rooms)
        setMenu(menuData.menuItems)
        setEvents(eventData.events)
      })
      .catch((error) => {
        if (active) setWorkspaceError(error.message)
      })
    return () => {
      active = false
    }
  }, [authStatus, user?.id])

  async function signIn(credentials) {
    const session = await api.post('/auth/login', credentials)
    applySession(session)
    navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
  }

  async function signUp(details) {
    const session = await api.post('/auth/register', details)
    applySession(session)
    navigate('/dashboard', { replace: true })
  }

  const isDemoSession = isDemoMode() || user?.id === demoUser.id

  async function signOut() {
    if (logoutPending) return
    if (isDemoMode() || user?.id === demoUser.id) {
      authEpochRef.current += 1
      exitDemoMode()
      setDemoExit({ key: location.key, pathname: location.pathname })
      setUser(null)
      setVenue(null)
      setReservations([])
      setTables([])
      setRooms([])
      setMenu([])
      setEvents([])
      setAuthStatus('unauthenticated')
      setAuthError('')
      setWorkspaceError('')
      setLogoutError('')
      navigate('/', { replace: true })
      return
    }
    setLogoutPending(true)
    setLogoutError('')
    try {
      await api.post('/auth/logout', {})
      setUser(null)
      setVenue(null)
      setReservations([])
      setTables([])
      setRooms([])
      setMenu([])
      setEvents([])
      setAuthStatus('unauthenticated')
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(error.message)
    } finally {
      setLogoutPending(false)
    }
  }

  function cycleTheme() {
    setTheme((currentTheme) => themes[(themes.indexOf(currentTheme) + 1) % themes.length])
  }

  function startDemoSession() {
    authEpochRef.current += 1
    setDemoExit(null)
    setUser(demoUser)
    setAuthStatus('authenticated')
    setAuthError('')
    setWorkspaceError('')
  }

  const path = location.pathname
  const isExitingDemoFromHere = demoExit?.key === location.key && demoExit?.pathname === path
  if (path === '/') {
    return (
      <Landing
        isAuthenticated={Boolean(user)}
        onDemoStart={startDemoSession}
        onLogout={signOut}
      />
    )
  }

  if (path === '/demo') {
    return (
      <Landing
        isAuthenticated={Boolean(user)}
        autoStartDemo
        onDemoStart={startDemoSession}
        onLogout={signOut}
      />
    )
  }

  if (authStatus === 'loading') {
    return <main className="auth-screen"><p className="auth-loading" role="status">{t('common.loading')}</p></main>
  }

  if (!user) {
    if (isExitingDemoFromHere) return <Navigate to="/" replace />
    if (path === '/register') {
      return <Register onSubmit={signUp} serverError={authStatus === 'error' ? authError : ''} onRetry={() => window.location.reload()} />
    }
    if (path !== '/login') return <Navigate to="/login" replace state={{ from: location }} />
    return <Login onSubmit={signIn} serverError={authStatus === 'error' ? authError : ''} onRetry={() => window.location.reload()} />
  }

  if (path === '/login' || path === '/register') return <Navigate to="/dashboard" replace />
  if (path === '/preview') {
    return <PublicPreview slug={venue?.slug} />
  }

  const currentPath = path === '/' ? '/dashboard' : path
  const pendingCount = reservations.filter((reservation) => reservation.status === 'PENDING').length
  const trialEndTime = venue?.trialEndsAt ? new Date(venue.trialEndsAt).getTime() : NaN
  const trialDaysLeft = Number.isFinite(trialEndTime)
    ? Math.max(0, Math.ceil((trialEndTime - trialClock) / 86400000))
    : null
  const trialExpired = trialDaysLeft === 0 && !['ACTIVE', 'PAID'].includes(venue?.plan)
  const subscriptionRequired = venue?.plan === 'UNPAID' || trialExpired
  const configuredPaymentLink = import.meta.env.VITE_STRIPE_PAYMENT_LINK
  const paymentLink = typeof configuredPaymentLink === 'string' && /^https:\/\//i.test(configuredPaymentLink)
    ? configuredPaymentLink
    : '#contact'

  return (
    <div className="app-shell">
      <TopBar
        user={user}
        theme={theme}
        onToggleTheme={cycleTheme}
        onLogout={signOut}
        logoutPending={logoutPending}
        logoutError={logoutError}
        isDemo={isDemoSession}
      />
      <div className="app-body">
        <Sidebar
          currentPath={currentPath}
          navigate={navigate}
          barName={venue?.name}
          pendingCount={pendingCount}
          modules={modules}
        />
        <main className="workspace">
          <div className="workspace-topline">
            <span>{t('nav.overview')} / {currentPath.slice(1).replaceAll('-', ' ').toUpperCase() || 'DASHBOARD'}</span>
            <span className="workspace-topline-status">
              {trialDaysLeft !== null && !trialExpired && ['PILOT', 'TRIAL'].includes(venue?.plan) && (
                <span className="trial-status-pill">
                  {(venue.plan === 'PILOT' ? t('billing.pilotRemaining') : t('billing.trialRemaining'))
                    .replace('{days}', String(trialDaysLeft))}
                </span>
              )}
            </span>
          </div>
          {isDemoSession && (
            <div
              role="status"
              style={{
                padding: '0.45rem 1rem',
                borderBottom: '1px solid color-mix(in srgb, var(--accent) 18%, transparent)',
                background: 'color-mix(in srgb, var(--accent) 5%, var(--bg-panel))',
                color: 'var(--accent)',
                fontSize: '0.7rem',
                letterSpacing: '0.04em',
              }}
            >
              {language === 'fi'
                ? 'Demotila — muutokset näkyvät vain tässä selaimessa'
                : 'Demo Mode — changes stay in your browser'}
            </div>
          )}
          <div className="page-content">
            {!venue ? (
              workspaceError ? (
                <div className="workspace-error" role="alert">
                  <span>{workspaceError}</span>
                  <button className="button button-secondary" type="button" onClick={retryWorkspace}>
                    {t('common.retry')}
                  </button>
                </div>
              ) : (
                <div className="workspace-loading" role="status">{t('common.loading')}</div>
              )
            ) : (
              <>
                {workspaceError && (
                  <div className="workspace-error" role="alert">
                    <span>{workspaceError}</span>
                    <button className="button button-secondary" type="button" onClick={retryWorkspace}>
                      {t('common.retry')}
                    </button>
                  </div>
                )}
              <Routes>
                <Route
                  path="/"
                  element={<Dashboard reservations={reservations} tables={tables} onRefresh={loadWorkspace} modules={modules} navigate={navigate} walkInReadyCount={walkInReadyCount} walkInAvailabilityError={walkInAvailabilityError} refreshWalkInAvailability={refreshWalkInAvailability} />}
                />
                <Route
                  path="/dashboard"
                  element={<Dashboard reservations={reservations} tables={tables} onRefresh={loadWorkspace} modules={modules} navigate={navigate} walkInReadyCount={walkInReadyCount} walkInAvailabilityError={walkInAvailabilityError} refreshWalkInAvailability={refreshWalkInAvailability} />}
                />
                <Route
                  path="/reservations"
                  element={<ReservationsPage reservations={reservations} tables={tables} onRefresh={loadWorkspace} />}
                />
                <Route
                  path="/menu"
                  element={<MenuPage menu={menu} onRefresh={loadWorkspace} />}
                />
                <Route
                  path="/events"
                  element={modules.events
                    ? <EventsPage events={events} onRefresh={loadWorkspace} />
                    : <Navigate to="/dashboard" replace />}
                />
                <Route
                  path="/website"
                  element={<WebsiteStudio venue={venue} onVenueChange={setVenue} menu={menu} events={events} navigate={navigate} />}
                />
                <Route
                  path="/floor-plan"
                  element={modules.floorPlan
                    ? <FloorPlan tables={tables} rooms={rooms} reservations={reservations} onRefresh={loadWorkspace} modules={modules} refreshWalkInAvailability={refreshWalkInAvailability} />
                    : <Navigate to="/dashboard" replace />}
                />
                <Route
                  path="/settings"
                  element={<SettingsPage venue={venue} onVenueChange={setVenue} theme={theme} onThemeChange={setTheme} modules={modules} onModulesChange={setModules} onRefresh={loadWorkspace} />}
                />
                <Route path="*" element={<section className="not-found"><div className="eyebrow">404</div><h1>PAGE NOT FOUND</h1><button className="button button-primary" onClick={() => navigate('/dashboard')}>{t('common.retry')}</button></section>} />
              </Routes>
              </>
            )}
          </div>
          <footer className="workspace-footer">
            <span>BARMAN VENUE MANAGEMENT</span>
          </footer>
        </main>
      </div>
      {subscriptionRequired && (
        <div className="trial-upgrade-overlay" role="dialog" aria-modal="true" aria-labelledby="trial-expired-title">
          <section className="trial-upgrade-card">
            <div className="eyebrow">BARMAN</div>
            <h1 id="trial-expired-title">{t('billing.expiredTitle')}</h1>
            <p>{t('billing.expiredDescription')}</p>
            <a className="button button-primary" href={paymentLink}>
              {t('billing.upgrade')}
            </a>
            <button className="button button-secondary" type="button" onClick={signOut} disabled={logoutPending}>
              {logoutPending ? t('common.saving') : t('billing.signOut')}
            </button>
            {logoutError && <p className="form-error" role="alert">{logoutError}</p>}
          </section>
        </div>
      )}
    </div>
  )
}

function PublicVenueRoute() {
  const { slug } = useParams()
  return <PublicPreview slug={slug} />
}

export default function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/v/:slug" element={<PublicVenueRoute />} />
          <Route path="*" element={<AppShell />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  )
}
