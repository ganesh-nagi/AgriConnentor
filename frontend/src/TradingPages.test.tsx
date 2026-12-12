import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OfferForm } from './TradingPages'

describe('buyer offer form', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('submits the selected quantity and price using the session CSRF header', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ token: 'csrf-test-value' }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 12 }) })
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><OfferForm listingId="7" unit="KG" minimum={10} /></MemoryRouter></QueryClientProvider>)

    fireEvent.change(screen.getByLabelText('Quantity (KG)'), { target: { value: '25' } })
    fireEvent.change(screen.getByLabelText('Offer price per KG'), { target: { value: '42.50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Submit offer' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/offer submitted/i))
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/auth/csrf', { credentials: 'same-origin' })
    const [, request] = fetchMock.mock.calls[1]
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/listings/7/offers')
    expect(request.headers.get('X-XSRF-TOKEN')).toBe('csrf-test-value')
    expect(JSON.parse(request.body)).toMatchObject({ requestedQuantity: 25, offeredPrice: 42.5 })
  })
})
