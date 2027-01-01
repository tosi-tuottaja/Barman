import { CircleUserRound, LogOut, Palette } from 'lucide-react'
import { Link } from 'react-router-dom'
import ConfirmSignOutModal from './ConfirmSignOutModal'
import LanguageToggle from './LanguageToggle'
import { useLanguage } from '../context/useLanguage'
import { requestSignOut } from '../utils/requestSignOut'

export default function TopBar({
  user,
  theme,
  onToggleTheme,
  onLogout,
  logoutPending,
  logoutError,
  isDemo = false,
}) {
  const { language, t } = useLanguage()
  const exitDemoLabel = t('top.exitDemo') !== 'top.exitDemo'
    ? t('top.exitDemo')
    : language === 'fi'
      ? 'Poistu demosta'
      : 'Exit demo'
  const logoutLabel = isDemo
    ? exitDemoLabel
    : logoutPending
      ? t('top.signingOut')
      : t('top.signOut')

  return (
    <>
    <header className="topbar">
      <div className="topbar-brand-group">
        <Link className="brand" to="/dashboard">
          <span className="brand-mark">B</span>
          <span>BARMAN<span className="brand-period">.</span></span>
        </Link>

        <button
          className="theme-toggle icon-button"
          type="button"
          onClick={onToggleTheme}
          aria-label={`Cycle panel theme (current: ${theme})`}
          title={`Panel theme: ${theme}`}
        >
          <Palette size={17} />
        </button>
      </div>

      <div className="topbar-center">
        <span className="online-indicator" />
        {t('top.management')}
      </div>

      <div className="topbar-right">
        <LanguageToggle />

        <div className="user-chip">
          <CircleUserRound size={18} />
          <span>{user?.name || 'ACCOUNT'}</span>
        </div>

        <button
          className="button button-secondary logout-button"
          type="button"
          onClick={() => requestSignOut(onLogout, logoutLabel)}
          disabled={logoutPending}
        >
          <LogOut size={15} />
          <span>{logoutLabel}</span>
        </button>

        {logoutError && <span className="logout-error" role="alert">{logoutError}</span>}
      </div>
    </header>
    <ConfirmSignOutModal />
    </>
  )
}