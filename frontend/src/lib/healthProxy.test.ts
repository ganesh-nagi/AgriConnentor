import { describe, expect, it } from 'vitest'
import { rewriteApiHealthPath } from './healthProxy'

describe('Vite health proxy rewrite', () => {
  it('rewrites the health endpoint without a query string', () => {
    expect(rewriteApiHealthPath('/api/health')).toBe('/actuator/health')
  })

  it('preserves query parameters while rewriting the health endpoint', () => {
    expect(rewriteApiHealthPath('/api/health?utm_source=chatgpt.com')).toBe('/actuator/health?utm_source=chatgpt.com')
  })

  it('leaves other API endpoints untouched', () => {
    expect(rewriteApiHealthPath('/api/v1/auth/me')).toBe('/api/v1/auth/me')
  })
})
