import { useCallback, useEffect, useRef } from 'react'
import { Armchair, ArrowRight, ArrowUpRight, CalendarCheck2, Globe2, LogOut } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { enterDemoMode } from '../api'
import ConfirmSignOutModal from '../components/ConfirmSignOutModal'
import LanguageToggle from '../components/LanguageToggle'
import { useLanguage } from '../context/useLanguage'
import { requestSignOut } from '../utils/requestSignOut'

export default function Landing({ isAuthenticated, onDemoStart, onLogout, autoStartDemo = false }) {
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const autoStarted = useRef(false)
  const features = [
    { icon: Armchair, title: t('landing.floorTitle'), description: t('landing.floorBody') },
    { icon: CalendarCheck2, title: t('landing.bookingTitle'), description: t('landing.bookingBody') },
    { icon: Globe2, title: t('landing.websiteTitle'), description: t('landing.websiteBody') },
  ]

  const logoutLabel = t('landing.logout') !== 'landing.logout'
    ? t('landing.logout')
    : language === 'fi'
      ? 'Kirjaudu ulos'
      : 'Sign out'

  const startDemo = useCallback(() => {
    enterDemoMode()
    onDemoStart()
    navigate('/dashboard', { replace: true })
  }, [navigate, onDemoStart])

  const handleLogout = useCallback(() => {
    if (typeof onLogout === 'function') {
      onLogout()
      return
    }
    try {
      localStorage.removeItem('token')
      localStorage.removeItem('authToken')
      localStorage.removeItem('barman_token')
    } catch {
      // Ignore storage errors in restricted contexts
    }
    navigate('/', { replace: true })
    window.location.reload()
  }, [navigate, onLogout])

  useEffect(() => {
    if (!autoStartDemo || autoStarted.current) return
    autoStarted.current = true
    startDemo()
  }, [autoStartDemo, startDemo])

  return (
    <>
    <main className="landing-site">
      <header className="landing-header">
        <Link className="landing-brand" to="/">
          <span className="landing-brand-mark">B</span>
          <span>BARMAN<span>.</span></span>
        </Link>
        <nav className="landing-nav">
          <Link to="/v/barman-ravintola">{t('landing.customerDemo')}</Link>
          <LanguageToggle />
          {isAuthenticated ? (
            <>
              <Link className="landing-nav-link" to="/dashboard">{t('landing.dashboard')}</Link>
              <button
                className="button button-secondary landing-nav-logout"
                type="button"
                onClick={() => requestSignOut(handleLogout, logoutLabel)}
              >
                <LogOut size={15} />
                <span>{logoutLabel}</span>
              </button>
            </>
          ) : (
            <>
              <Link className="landing-nav-link" to="/login">{t('landing.login')}</Link>
              <Link className="button button-primary landing-nav-cta" to="/register">{t('landing.startFree')}</Link>
            </>
          )}
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <span className="landing-kicker">{t('landing.kicker')}</span>
          <h1>{t('landing.hero')}</h1>
          <p>{t('landing.subheadline')}</p>
          <div className="landing-hero-actions">
            <Link className="button button-primary" to={isAuthenticated ? '/dashboard' : '/register'}>
              {isAuthenticated ? t('landing.dashboard') : t('landing.startFree')}
              <ArrowRight size={17} />
            </Link>
            {!isAuthenticated && (
              <Link className="button button-secondary" to="/login">
                {t('landing.login')}
              </Link>
            )}
          </div>
          <div className="landing-pricing-line">{t('landing.pricing')}</div>
        </div>
        <div className="landing-product-card" aria-label={t('landing.previewLabel')}>
          <div className="landing-product-top">
            <span><i /> {t('landing.productLive')}</span>
            <span>{t('landing.previewLive')}</span>
          </div>
          <div className="landing-product-title">
            <span>{t('landing.productSubtitle')}</span>
            <strong>{t('landing.productTitle')}</strong>
          </div>
          <div className="landing-table-map" aria-hidden="true">
            <span className="landing-table landing-table-seated">T-01</span>
            <span className="landing-table">T-02</span>
            <span className="landing-table landing-table-booked">T-03</span>
            <span className="landing-table landing-table-seated">T-04</span>
            <span className="landing-table landing-table-seated">T-05</span>
            <span className="landing-table">T-06</span>
          </div>
          <div className="landing-product-foot">
            <span>{t('landing.productFooter')}</span>
            <strong>{t('landing.productFooterBody')}</strong>
          </div>
          <div className="landing-product-metrics">
            <div><strong>48</strong><span>{t('landing.metricCovers')}</span></div>
            <div><strong>T-04</strong><span>{t('landing.metricOccupied')}</span></div>
            <div><strong>●</strong><span>{t('landing.metricBooking')}</span></div>
          </div>
          <button className="landing-preview-cta" type="button" onClick={startDemo}>
            {t('landing.previewCta')} <ArrowUpRight size={16} />
          </button>
        </div>
      </section>

      <section className="landing-features" aria-label={t('landing.featuresLabel')}>
        {features.map(({ icon: Icon, title, description }, index) => (
          <article className="landing-feature-card" key={title}>
            <div className="landing-feature-icon"><Icon size={20} /></div>
            <span className="landing-feature-index">0{index + 1}</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </article>
        ))}
      </section>

      <footer className="landing-footer">
        <span>BARMAN<span>.</span> — {t('landing.pricing')}</span>
        <Link to={isAuthenticated ? '/dashboard' : '/register'}>
          {isAuthenticated ? t('landing.dashboard') : t('landing.startFree')}
        </Link>
      </footer>
    </main>
    <ConfirmSignOutModal />
    </>
  )
}