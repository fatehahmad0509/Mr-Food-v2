import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import tr from './locales/tr.json'
import en from './locales/en.json'
import ru from './locales/ru.json'
import az from './locales/az.json'

// Set English as default for first-time visitors (no stored preference yet)
if (!localStorage.getItem('mrfood_lang')) {
  localStorage.setItem('mrfood_lang', 'en')
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { tr: { translation: tr }, en: { translation: en }, ru: { translation: ru }, az: { translation: az } },
    supportedLngs: ['tr', 'en', 'ru', 'az'],
    load: 'languageOnly', // "en-US" -> "en"
    fallbackLng: 'en',
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'mrfood_lang',
      caches: ['localStorage'],
    },
    interpolation: { escapeValue: false },
  })

// Keep the <html lang> attribute in sync with the selected language
const syncHtmlLang = (lng) => {
  document.documentElement.lang = (lng || 'en').slice(0, 2)
}
syncHtmlLang(i18n.resolvedLanguage || i18n.language)
i18n.on('languageChanged', syncHtmlLang)

export default i18n
