import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from './i18n'
import { OfferForm, OrderDetailPage } from './TradingPages'

describe('buyer offer form', () => {
  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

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

  it('renders localized labels in Telugu when language changes', async () => {
    await i18n.changeLanguage('te')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><OfferForm listingId="7" unit="KG" minimum={10} /></MemoryRouter></QueryClientProvider>)

    expect(screen.getByRole('heading', { name: 'కొనుగోలు ప్రతిపాదన పంపండి' })).toBeInTheDocument()
    expect(screen.getByLabelText('పరిమాణం (KG)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ప్రతిపాదన పంపండి' })).toBeInTheDocument()
  })
})

describe('order detail page', () => {
  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

  it('shows a direct link to /transport and translates labels to Hindi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 88,
        orderNumber: 'ORD-88',
        status: 'CONFIRMED',
        commodity: 'Tomato',
        listingTitle: 'Fresh Tomatoes',
        quantity: 50,
        unit: 'KG',
        unitPrice: 30,
        produceAmount: 1500,
        transportCharge: null,
        deliveryDate: '2026-12-20',
        deliveryAddress: 'Vijayawada Market',
        sellerContact: { fullName: 'Raju', phone: '9999999999' },
        buyerContact: { fullName: 'Sita', phone: '8888888888' },
        history: [],
      }),
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/orders/88']}>
          <Routes>
            <Route path="/orders/:id" element={<OrderDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const transportLink = await screen.findByRole('link', { name: 'Arrange or track transport' })
    expect(transportLink).toHaveAttribute('href', '/transport')

    await i18n.changeLanguage('hi')
    expect(await screen.findByRole('heading', { name: 'ऑर्डर विवरण' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'परिवहन तय करें या ट्रैक करें' })).toHaveAttribute('href', '/transport')
    expect(screen.getByText('पुष्टि हुई')).toBeInTheDocument()
  })
})
