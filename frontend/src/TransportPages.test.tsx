import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import i18n from './i18n'
import { ShipmentPage, TransportationPage } from './TransportPages'

const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data })

describe('seller transportation workspace', () => {
  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

  it('filters the seller order, shows eligible transport and records separate freight terms', async () => {
    const order = {
      id: 501,
      orderNumber: 'DEMO-501',
      sellerId: 41,
      listingTitle: 'Fresh tomatoes',
      quantity: 20,
      unit: 'KG',
      produceAmount: 600,
      pickupAddress: 'Eluru Farm Gate',
      pickupLatitude: 16.7107,
      pickupLongitude: 81.0952,
      deliveryAddress: 'City market',
      status: 'CONFIRMED',
    }
    const vehicle = {
      transporterUserId: 73,
      transporterName: 'Eluru Carrier',
      contactPhone: '+910000000001',
      state: 'Andhra Pradesh',
      district: 'Eluru',
      servesDestination: true,
      vehicleId: 86,
      vehicleType: 'TRUCK',
      registrationNumber: 'AP01AB1234',
      capacityQuantity: 500,
      capacityUnit: 'KG',
      capacityKg: 500,
      details: 'Covered vehicle',
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 41, email: 'seller@test.local', fullName: 'Seller', roles: ['SELLER'] })
      if (path === '/api/v1/orders') return response([order])
      if (path === '/api/v1/transporters/search?orderId=501') return response([vehicle])
      if (path === '/api/v1/auth/csrf') return response({ token: 'test-csrf' })
      if (path === '/api/v1/orders/501/transport-assignment' && init?.method === 'POST') return response({ id: 99, shipmentId: 901 }, 201)
      return response({ detail: 'Unexpected request' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><TransportationPage /></MemoryRouter></QueryClientProvider>)

    await screen.findByRole('option', { name: /DEMO-501.*Fresh tomatoes/ })
    expect(screen.queryByRole('option', { name: /other seller/i })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Confirmed order'), { target: { value: '501' } })
    expect(await screen.findByText('Serves pickup & destination')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Call \+910000000001/ })).toHaveAttribute('href', 'tel:+910000000001')
    fireEvent.click(screen.getByRole('button', { name: 'Record agreed transport terms' }))
    expect(await screen.findByRole('heading', { name: /Transport proposal for DEMO-501/ })).toBeInTheDocument()
    expect((screen.getByLabelText('Pickup address') as HTMLInputElement).value).toBe('Eluru Farm Gate')
    expect((screen.getByLabelText('Pickup latitude (optional)') as HTMLInputElement).value).toBe('16.7107')
    expect((screen.getByLabelText('Pickup longitude (optional)') as HTMLInputElement).value).toBe('81.0952')
    fireEvent.click(screen.getByRole('button', { name: 'Create proposal' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Transport proposal created/))
    expect(screen.getByRole('link', { name: 'Open shipment' })).toHaveAttribute('href', '/shipments/901')
    const proposalCall = fetchMock.mock.calls.find(([path]) => String(path) === '/api/v1/orders/501/transport-assignment')
    expect(JSON.parse(String(proposalCall?.[1]?.body))).toMatchObject({
      transporterUserId: 73,
      vehicleId: 86,
      cargoQuantity: 20,
      unit: 'KG',
      pickupAddress: 'Eluru Farm Gate',
      pickupLatitude: 16.7107,
      pickupLongitude: 81.0952,
      agreedCharge: 0,
      payerParty: 'SELLER',
    })
  })

  it('falls back to Farm pickup point and translates transporter search in Telugu', async () => {
    await i18n.changeLanguage('te')
    const order = { id: 502, orderNumber: 'DEMO-502', sellerId: 41, listingTitle: 'Onions', quantity: 10, unit: 'KG', produceAmount: 300, deliveryAddress: 'Guntur market', status: 'CONFIRMED' }
    const vehicle = { transporterUserId: 74, transporterName: 'Guntur Carrier', state: 'Andhra Pradesh', district: 'Guntur', servesDestination: true, vehicleId: 87, vehicleType: 'PICKUP', registrationNumber: 'AP07XY9999', capacityQuantity: 200, capacityUnit: 'KG', capacityKg: 200 }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 41, email: 'seller@test.local', fullName: 'Seller', roles: ['SELLER'] })
      if (path === '/api/v1/orders') return response([order])
      if (path === '/api/v1/transporters/search?orderId=502') return response([vehicle])
      return response([], 200)
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><TransportationPage /></MemoryRouter></QueryClientProvider>)

    expect(await screen.findByRole('heading', { name: 'ఆర్డర్ కోసం రవాణాను కనుగొనండి' })).toBeInTheDocument()
    await screen.findByRole('option', { name: /DEMO-502/ })
    fireEvent.change(screen.getByLabelText('నిర్ధారించిన ఆర్డర్'), { target: { value: '502' } })
    expect(await screen.findByText('పికప్ మరియు గమ్యం రెండింటికీ సేవ')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'కుదిరిన రవాణా నిబంధనలు నమోదు చేయండి' }))
    expect((screen.getByLabelText('పికప్ చిరునామా') as HTMLInputElement).value).toBe('పొలం పికప్ ప్రదేశం')
  })

  it('surfaces malformed dates cleanly in proposal.error without throwing an uncaught RangeError', async () => {
    const order = {
      id: 503,
      orderNumber: 'DEMO-503',
      sellerId: 41,
      listingTitle: 'Tomatoes',
      quantity: 20,
      unit: 'KG',
      produceAmount: 600,
      pickupAddress: 'Eluru Farm Gate',
      deliveryAddress: 'City market',
      status: 'CONFIRMED',
    }
    const vehicle = {
      transporterUserId: 73,
      transporterName: 'Eluru Carrier',
      state: 'Andhra Pradesh',
      district: 'Eluru',
      servesDestination: true,
      vehicleId: 86,
      vehicleType: 'TRUCK',
      registrationNumber: 'AP01AB1234',
      capacityQuantity: 500,
      capacityUnit: 'KG',
      capacityKg: 500,
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 41, email: 'seller@test.local', fullName: 'Seller', roles: ['SELLER'] })
      if (path === '/api/v1/orders') return response([order])
      if (path === '/api/v1/transporters/search?orderId=503') return response([vehicle])
      return response([], 200)
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><TransportationPage /></MemoryRouter></QueryClientProvider>)

    await screen.findByRole('option', { name: /DEMO-503/ })
    fireEvent.change(screen.getByLabelText('Confirmed order'), { target: { value: '503' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Record agreed transport terms' }))
    const pickupInput = await screen.findByLabelText('Expected pickup')
    fireEvent.change(pickupInput, { target: { value: '' } })
    fireEvent.submit(pickupInput.closest('form')!)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Invalid expected pickup date/)
  })
})

describe('shipment and transporter safeguards', () => {
  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

  it('hides GPS metadata for empty location objects and gates buyer freight approval on PENDING', async () => {
    const shipmentPayload = {
      id: 901,
      status: 'CANCELLED',
      orderNumber: 'ORD-901',
      assignmentId: 55,
      vehicleType: 'TRUCK',
      registrationNumber: 'AP01AB1234',
      agreedCharge: 500,
      payerParty: 'BUYER',
      buyerFreightApprovedAt: null,
      buyer_id: 22,
      seller_id: 41,
      transporterUserId: 73,
      timeline: [],
    }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 22, email: 'buyer@test.local', fullName: 'Buyer', roles: ['BUYER'] })
      if (path === '/api/v1/shipments/901') return response(shipmentPayload)
      if (path === '/api/v1/shipments/901/locations') return response({ current: {}, trackingActive: false })
      return response({}, 404)
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/shipments/901']}>
          <Routes>
            <Route path="/shipments/:id" element={<ShipmentPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('No location received yet')).toBeInTheDocument()
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Device GPS/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Approve freight/i })).not.toBeInTheDocument()
  })

  it('defaults OTP checkpoint stage from status, clears input on verify, and hides form when DELIVERED', async () => {
    let shipmentStatus = 'ASSIGNED'
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 73, email: 'transporter@test.local', fullName: 'Carrier', roles: ['TRANSPORTER'] })
      if (path === '/api/v1/auth/csrf') return response({ token: 'csrf-token' })
      if (path === '/api/v1/shipments/902') {
        return response({
          id: 902,
          status: shipmentStatus,
          orderNumber: 'ORD-902',
          assignmentId: 56,
          vehicleType: 'TRUCK',
          registrationNumber: 'AP01AB1234',
          agreedCharge: 500,
          payerParty: 'SELLER',
          transporterUserId: 73,
          timeline: [],
        })
      }
      if (path === '/api/v1/shipments/902/locations') return response({ current: null, trackingActive: false })
      if (path === '/api/v1/shipments/902/otp/verify' && init?.method === 'POST') {
        shipmentStatus = 'DELIVERED'
        return response({ ok: true })
      }
      return response({}, 404)
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/shipments/902']}>
          <Routes>
            <Route path="/shipments/:id" element={<ShipmentPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const stageSelect = (await screen.findByLabelText('Checkpoint')) as HTMLSelectElement
    expect(stageSelect.value).toBe('PICKUP')

    const codeInput = screen.getByLabelText('Code') as HTMLInputElement
    fireEvent.change(codeInput, { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify code' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Verify code' })).not.toBeInTheDocument())
  })

  it('disables transporter inline OTP accept button until buyer freight is approved', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return response({ id: 73, email: 'transporter@test.local', fullName: 'Carrier', roles: ['TRANSPORTER'] })
      if (path === '/api/v1/transporter/profile') return response({ companyName: 'Carrier', availabilityStatus: 'AVAILABLE', operatingAreas: [] })
      if (path === '/api/v1/transporter/vehicles') return response([])
      if (path === '/api/v1/transporter/assignments') {
        return response([{
          id: 301,
          shipmentId: 903,
          orderNumber: 'ORD-903',
          cargoQuantity: 50,
          unit: 'KG',
          agreedCharge: 400,
          payerParty: 'BUYER',
          buyerFreightApprovedAt: null,
          status: 'PROPOSED',
          shipmentStatus: 'PENDING',
        }])
      }
      return response({}, 404)
    }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={client}><MemoryRouter><TransportationPage /></MemoryRouter></QueryClientProvider>)

    const acceptButton = await screen.findByRole('button', { name: 'Accept with OTP' })
    expect(acceptButton).toBeDisabled()
  })
})
