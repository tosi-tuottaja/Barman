import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle'
import { useLanguage } from '../context/useLanguage'

export default function Login({ onSubmit, serverError, onRetry }) {
  const { t } = useLanguage()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setFormError('')

    try {
      await onSubmit({ email: email.trim(), password })
    } catch (error) {
      setFormError(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="auth-card-header">
          <Link className="brand auth-brand" to="/">
            <span className="brand-mark">B</span>
            <span>BARMAN<span className="brand-period">.</span></span>
          </Link>
          <LanguageToggle />
        </div>

        <div className="eyebrow">{t('auth.loginEyebrow')}</div>
        <h1 id="login-title">{t('auth.loginTitle')}</h1>
        <p className="auth-description">{t('auth.loginDescription')}</p>

        {(serverError || formError) && (
          <div className="auth-alert" role="alert">
            <span>{formError || serverError}</span>
            {serverError && (
              <button type="button" className="text-button" onClick={onRetry}>
                {t('auth.retry')}
              </button>
            )}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>{t('auth.email')}</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{t('auth.password')}</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
            {submitting ? t('auth.signingIn') : t('auth.signIn')}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="auth-switch">
          {t('auth.registerPrompt')} <Link to="/register">{t('auth.registerLink')}</Link>
        </p>
      </section>

      <p className="auth-footer">{t('auth.footer')}</p>
    </main>
  )
}