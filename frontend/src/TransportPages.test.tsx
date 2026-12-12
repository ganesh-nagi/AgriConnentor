import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { TransportationPage } from './TransportPages'

const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data })

describe('seller transportation workspace', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('filters the seller order, shows eligible transport and records separate freight terms', async () => {
    const order = { id: 501, orderNumber: 'DEMO-501', sellerId: 41, listingTitle: 'Fresh tomatoes', quantity: 20, unit: 'KG', produceAmount: 600, deliveryAddress: 'City market', status: 'CONFIRMED' }
    const vehicle = { transporterUserId: 73, transporterName: 'Eluru Carrier', contactPhone: '+910000000001', state: 'Andhra Pradesh', district: 'Eluru', vehicleId: 86, vehicleType: 'TRUCK', registrationNumber: 'AP01AB1234', capacityQuantity: 500, capacityUnit: 'KG', capacityKg: 500, details: 'Covered vehicle' }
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
    expect(await screen.findByRole('link', { name: /Call \+910000000001/ })).toHaveAttribute('href', 'tel:+910000000001')
    fireEvent.click(screen.getByRole('button', { name: 'Record agreed transport terms' }))
    expect(await screen.findByRole('heading', { name: /Transport proposal for DEMO-501/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create proposal' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Transport proposal created/))
    expect(screen.getByRole('link', { name: 'Open shipment' })).toHaveAttribute('href', '/shipments/901')
    const proposalCall = fetchMock.mock.calls.find(([path]) => String(path) === '/api/v1/orders/501/transport-assignment')
    expect(JSON.parse(String(proposalCall?.[1]?.body))).toMatchObject({ transporterUserId: 73, vehicleId: 86, cargoQuantity: 20, unit: 'KG', agreedCharge: 0, payerParty: 'SELLER' })
  })
})
