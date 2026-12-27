import { useLanguage } from '../context/useLanguage'

export default function LanguageToggle() {
  const { language, setLanguage } = useLanguage()

  return (
    <button
      className="language-toggle"
      type="button"
      onClick={() => setLanguage(language === 'fi' ? 'en' : 'fi')}
      aria-label={language === 'fi' ? 'Switch to English' : 'Vaihda suomeksi'}
      title={language === 'fi' ? 'Switch to English' : 'Vaihda suomeksi'}
    >
      <span className={language === 'fi' ? 'selected' : ''}>FI</span>
      <i aria-hidden="true" />
      <span className={language === 'en' ? 'selected' : ''}>EN</span>
    </button>
  )
}
