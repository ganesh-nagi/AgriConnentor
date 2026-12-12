export interface BackendHealth {
  status: string
}

let csrfToken: string | undefined
let sessionGeneration = 0

export class StaleSessionResponseError extends Error {
  constructor() {
    super('Your account session changed. Please try again.')
    this.name = 'StaleSessionResponseError'
  }
}

export function beginSessionGeneration(): number {
  sessionGeneration += 1
  csrfToken = undefined
  return sessionGeneration
}

export function clearCsrfToken(): void {
  csrfToken = undefined
}

export function publishSessionChange(): void {
  window.dispatchEvent(new Event('agriconnentor:session-change'))
  try {
    window.localStorage.setItem('agriconnentor.auth-change', `${Date.now()}-${crypto.randomUUID()}`)
  } catch {
    // BroadcastChannel is not required; focus revalidation remains available when storage is blocked.
  }
}

export interface SessionUser {
  id: number
  email: string
  fullName: string
  roles: string[]
  permissions: string[]
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/v1/')) throw new TypeError('API paths must start with /api/v1/')
  const requestGeneration = sessionGeneration
  const method = (init.method ?? 'GET').toUpperCase()
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const response = await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })
    if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
    if (!response.ok) throw new Error(`CSRF bootstrap failed (${response.status})`)
    const nextCsrfToken = ((await response.json()) as { token: string }).token
    if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
    csrfToken = nextCsrfToken
  }
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) headers.set('X-XSRF-TOKEN', csrfToken)
  const result = await fetch(path, { ...init, method, headers, credentials: 'same-origin' })
  if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
  if (result.status === 204) return undefined as T
  const payload = (await result.json().catch(() => ({}))) as T & { detail?: string; message?: string }
  if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
  if (!result.ok) throw new Error(payload.detail ?? payload.message ?? `Request failed (${result.status})`)
  if (path.endsWith('/auth/login') || path.endsWith('/auth/logout')) csrfToken = undefined
  return payload
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const requestGeneration = sessionGeneration
  const result = await fetch('/api/v1/auth/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
  if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
  if (result.status === 401) return null
  if (!result.ok) throw new Error(`Session check failed (${result.status})`)
  const user = (await result.json()) as SessionUser
  if (requestGeneration !== sessionGeneration) throw new StaleSessionResponseError()
  return user
}

export async function apiGet<T>(path: string): Promise<T> {
  if (!path.startsWith('/api/')) {
    throw new TypeError('API paths must be same-origin and start with /api/')
  }

  const response = await fetch(path, {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  })

  if (!response.ok) {
    throw new Error(`Backend health request failed (${response.status})`)
  }

  return (await response.json()) as T
}

export function getBackendHealth(): Promise<BackendHealth> {
  return apiGet<BackendHealth>('/api/health')
}
