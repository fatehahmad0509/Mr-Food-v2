// Locale-aware formatting helpers shared across pages.

const LOCALE_BY_LANG = { tr: 'tr-TR', en: 'en-US', ru: 'ru-RU', az: 'az-AZ' }

/**
 * Returns the supported language code that i18next is currently using.
 * Falls back to English if the detected language is not supported.
 */
export function getLang(i18n) {
  const code = (i18n.resolvedLanguage || i18n.language || 'en').slice(0, 2).toLowerCase()
  return LOCALE_BY_LANG[code] ? code : 'en'
}

/**
 * Formats a date (ISO string, "YYYY-MM-DD" or Date) in the user's language.
 * Date-only strings are parsed as local dates to avoid timezone day shifts.
 */
export function formatDate(value, lang, options = { day: 'numeric', month: 'short' }) {
  if (!value) return ''

  let date
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number)
    date = new Date(y, m - 1, d)
  } else {
    date = new Date(value)
  }

  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString(LOCALE_BY_LANG[lang] || 'en-US', options)
}

/**
 * Splits a sentence into [head, lastWord] so the last word can be highlighted.
 * Works for every language because it never relies on specific words.
 */
export function splitLastWord(text) {
  const words = String(text || '').trim().split(/\s+/)
  const last = words.pop() || ''
  return [words.join(' '), last]
}
