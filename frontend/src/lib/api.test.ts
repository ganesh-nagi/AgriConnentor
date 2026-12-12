import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, beginSessionGeneration, StaleSessionResponseError } from './api'

describe('authenticated request generations', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('discards a response body that finishes after the active account changes', async () => {
    let finishBody: ((value: unknown) => void) | undefined
    let markJsonStarted: (() => void) | undefined
    const jsonStarted = new Promise<void>(resolve => { markJsonStarted = resolve })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => {
        markJsonStarted?.()
        return new Promise(resolve => { finishBody = resolve })
      },
    }))

    const pendingRequest = apiRequest<{ owner: string }>('/api/v1/profile')
    await jsonStarted
    beginSessionGeneration()
    finishBody?.({ owner: 'previous account' })

    await expect(pendingRequest).rejects.toBeInstanceOf(StaleSessionResponseError)
  })
})
