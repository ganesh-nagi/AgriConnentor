import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import te from './locales/te.json'
import hi from './locales/hi.json'
import i18n from './i18n'

function keys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [prefix]
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key)).sort()
}

describe('translation dictionaries', () => {
  it('have complete English, Telugu and Hindi key parity', () => {
    expect(keys(te)).toEqual(keys(en))
    expect(keys(hi)).toEqual(keys(en))
  })

  it('persists the selected language and updates the document language', async () => {
    await i18n.changeLanguage('te')
    expect(window.localStorage.getItem('agriconnentor.language')).toBe('te')
    expect(document.documentElement.lang).toBe('te')
    await i18n.changeLanguage('en')
  })
})
