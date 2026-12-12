import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import te from './locales/te.json'
import hi from './locales/hi.json'

function flattenedKeys(value: unknown, parent = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return parent ? [parent] : []
  return Object.entries(value).flatMap(([key, child]) => flattenedKeys(child, parent ? `${parent}.${key}` : key)).sort()
}

describe('locale resources', () => {
  it('keep English, Telugu and Hindi translation keys in sync', () => {
    const english = flattenedKeys(en)
    expect(flattenedKeys(te)).toEqual(english)
    expect(flattenedKeys(hi)).toEqual(english)
  })
})
