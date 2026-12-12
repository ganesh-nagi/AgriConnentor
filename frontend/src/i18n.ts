import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import te from './locales/te.json'
import hi from './locales/hi.json'

export const supportedLanguages = ['en', 'te', 'hi'] as const
export type SupportedLanguage = (typeof supportedLanguages)[number]

function initialLanguage(): SupportedLanguage {
  const stored = window.localStorage.getItem('agriconnentor.language')
  return supportedLanguages.includes(stored as SupportedLanguage) ? (stored as SupportedLanguage) : 'en'
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, te: { translation: te }, hi: { translation: hi } },
  lng: initialLanguage(),
  fallbackLng: 'en',
  supportedLngs: [...supportedLanguages],
  interpolation: { escapeValue: false },
  returnNull: false,
})

i18n.on('languageChanged', (language) => {
  const safeLanguage = supportedLanguages.includes(language as SupportedLanguage) ? language : 'en'
  window.localStorage.setItem('agriconnentor.language', safeLanguage)
  document.documentElement.lang = safeLanguage
})
document.documentElement.lang = i18n.language

export default i18n
