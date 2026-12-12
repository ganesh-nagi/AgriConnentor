import { useTranslation } from 'react-i18next'
import i18n, { supportedLanguages, type SupportedLanguage } from '../i18n'

const languageLabels: Record<SupportedLanguage, string> = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' }

export function LanguageSwitcher() {
  const { t } = useTranslation()
  return (
    <label className="language-switcher">
      <span>{t('common.language')}</span>
      <select aria-label={t('common.language')} value={i18n.resolvedLanguage ?? 'en'}
        onChange={(event) => { void i18n.changeLanguage(event.target.value) }}>
        {supportedLanguages.map((language) => <option key={language} value={language}>{languageLabels[language]}</option>)}
      </select>
    </label>
  )
}
