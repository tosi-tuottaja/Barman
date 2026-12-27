import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import LanguageToggle from '../components/LanguageToggle'
import { useLanguage } from '../context/useLanguage'

export default function Register({ onSubmit, serverError, onRetry }) {
  const { t } = useLanguage()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [barName, setBarName] = useState('')
  const [promoCode, setPromoCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')

    if (password !== confirmPassword) {
      setFormError(t('auth.passwordMismatch'))
      return
    }

    setSubmitting(true)

    try {
      await onSubmit({
        name: name.trim(),
        email: email.trim(),
        barName: barName.trim(),
        promoCode: promoCode.trim() || undefined,
        password,
      })
    } catch (error) {
      setFormError(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="register-title">
        <div className="auth-card-header">
          <Link className="brand auth-brand" to="/">
            <span className="brand-mark">B</span>
            <span>BARMAN<span className="brand-period">.</span></span>
          </Link>
          <LanguageToggle />
        </div>

        <div className="eyebrow">{t('auth.registerEyebrow')}</div>
        <h1 id="register-title">{t('auth.registerTitle')}</h1>
        <p className="auth-description">{t('auth.registerDescription')}</p>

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
            <span>{t('auth.name')}</span>
            <input
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>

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
            <span>{t('auth.venueName')}</span>
            <input
              name="barName"
              autoComplete="organization"
              required
              value={barName}
              onChange={(event) => setBarName(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{t('auth.promoCode')}</span>
            <input
              name="promoCode"
              autoComplete="off"
              value={promoCode}
              onChange={(event) => setPromoCode(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{t('auth.password')}</span>
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{t('auth.confirmPassword')}</span>
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>

          <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
            {submitting ? t('auth.creatingAccount') : t('auth.createAccount')}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="auth-switch">
          {t('auth.loginPrompt')} <Link to="/login">{t('auth.loginLink')}</Link>
        </p>
      </section>

      <p className="auth-footer">{t('auth.footer')}</p>
    </main>
  )
}