import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import i18n from './i18n'

function renderApp(initialPath = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AgriConnentor landing page', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'UP' }),
    }))
  })

  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

  it('renders the landing content and reports live backend health', async () => {
    renderApp()

    expect(screen.getByRole('heading', { name: /good things grow/i })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Backend connected')
    })
    expect(fetch).toHaveBeenCalledWith('/api/health', expect.any(Object))
  })

  it('shows the unavailable state when the health endpoint fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    renderApp()

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Backend unavailable')
    }, { timeout: 3_000 })
  })

  it('offers exactly the four public account types on registration', () => {
    renderApp('/register')
    const accountType = screen.getByLabelText('Account type')
    expect(accountType.querySelectorAll('option')).toHaveLength(4)
    expect(accountType).not.toHaveTextContent('ADMIN')
  })

  it('keeps the login form mounted while changing languages', async () => {
    renderApp('/login')
    const email = screen.getByLabelText('Email')
    fireEvent.change(email, { target: { value: 'seller@example.test' } })
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'te' } })
    expect(await screen.findByRole('heading', { name: 'మళ్లీ స్వాగతం' })).toBeInTheDocument()
    expect((screen.getByLabelText('ఈమెయిల్') as HTMLInputElement).value).toBe('seller@example.test')
    expect(document.documentElement.lang).toBe('te')
  })

  it('shows seller activity as readable dashboard metrics', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (path: string) => {
      if (path === '/api/v1/auth/me') return { ok: true, status: 200, json: async () => ({ id: 1, email: 'seller@example.test', fullName: 'Demo Seller', roles: ['SELLER'], permissions: [] }) }
      if (path === '/api/v1/dashboard/seller') return { ok: true, status: 200, json: async () => ({ role: 'SELLER', activeListings: 3, totalListings: 3, pendingOffers: 2, agreementsToConfirm: 1, salesOrders: 0, paymentsDue: 0, grossSalesAmount: 0 }) }
      if (path === '/api/v1/listings/mine') return { ok: true, status: 200, json: async () => [
        { id: 101, status: 'PUBLISHED', title: 'Tomatoes', commodity: 'Tomato', availableQuantity: 25, unit: 'KG', askingPrice: 20 },
        { id: 102, status: 'PARTIALLY_SOLD', title: 'Onions', commodity: 'Onion', availableQuantity: 30, unit: 'KG', askingPrice: 18 },
        { id: 103, status: 'PUBLISHED', title: 'Rice', commodity: 'Rice', availableQuantity: 40, unit: 'KG', askingPrice: 32 },
      ] }
      if (path === '/api/v1/listings/101/offers' || path === '/api/v1/listings/102/offers' || path === '/api/v1/listings/103/offers') return { ok: true, status: 200, json: async () => [] }
      if (path === '/api/v1/agreements/mine' || path === '/api/v1/orders' || path === '/api/v1/finance/obligations') return { ok: true, status: 200, json: async () => [] }
      if (path === '/api/v1/notifications/unread-count') return { ok: true, status: 200, json: async () => ({ unreadCount: 0 }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    renderApp('/dashboard')
    expect(await screen.findByText('Active produce')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument())
    expect(screen.getByText('Payments due')).toBeInTheDocument()
    expect(screen.queryByText('dashboard.paymentsDue')).not.toBeInTheDocument()
    expect(screen.getByText('Tomatoes')).toBeInTheDocument()
    expect(screen.queryByText(/"activeListings"/)).not.toBeInTheDocument()
  })

  it('revalidates shared-cookie tabs and removes the previous account workspace', async () => {
    const requests: string[] = []
    let identityReads = 0
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string) => {
      const path = String(input)
      requests.push(path)
      if (path === '/api/v1/auth/me') {
        identityReads += 1
        const user = identityReads === 1
          ? { id: 1, email: 'seller01@demo.agriconnentor.local', fullName: 'Seller One', roles: ['SELLER'], permissions: [] }
          : { id: 12, email: 'buyer02@demo.agriconnentor.local', fullName: 'Buyer Two', roles: ['BUYER'], permissions: [] }
        return { ok: true, status: 200, json: async () => user }
      }
      if (path === '/api/v1/dashboard/seller') return { ok: true, status: 200, json: async () => ({ role: 'SELLER', activeListings: 3, totalListings: 3, pendingOffers: 2, agreementsToConfirm: 1, salesOrders: 0, paymentsDue: 0, grossSalesAmount: 0 }) }
      if (path === '/api/v1/listings/mine') return { ok: true, status: 200, json: async () => [{ id: 88, status: 'PUBLISHED', title: 'Private seller crop', commodity: 'Tomato', availableQuantity: 8, unit: 'KG', askingPrice: 12 }] }
      if (path === '/api/v1/offers/mine' || path === '/api/v1/agreements/mine' || path === '/api/v1/orders' || path === '/api/v1/finance/obligations' || path.startsWith('/api/v1/marketplace?')) return { ok: true, status: 200, json: async () => [] }
      if (path === '/api/v1/notifications/unread-count') return { ok: true, status: 200, json: async () => ({ unreadCount: 0 }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    renderApp('/dashboard')

    expect((await screen.findAllByText('seller01@demo.agriconnentor.local')).length).toBeGreaterThan(0)
    expect(await screen.findByText('Private seller crop')).toBeInTheDocument()
    fireEvent(window, new StorageEvent('storage', { key: 'agriconnentor.auth-change' }))

    expect((await screen.findAllByText('buyer02@demo.agriconnentor.local')).length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.queryByText('Private seller crop')).not.toBeInTheDocument())
    expect(screen.queryAllByText('seller01@demo.agriconnentor.local')).toHaveLength(0)
    expect(screen.queryByRole('link', { name: /my produce/i })).not.toBeInTheDocument()
    expect(requests).toContain('/api/v1/marketplace?size=4')
    expect(identityReads).toBeGreaterThanOrEqual(2)
  })

  it('blocks a buyer from seller listing routes before requesting seller data', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string) => {
      const path = String(input)
      requests.push(path)
      if (path === '/api/v1/auth/me') return { ok: true, status: 200, json: async () => ({ id: 2, email: 'buyer@example.test', fullName: 'Demo Buyer', roles: ['BUYER'], permissions: [] }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    renderApp('/listings')

    expect(await screen.findByRole('heading', { name: 'Access not available' })).toBeInTheDocument()
    expect(requests).not.toContain('/api/v1/listings/mine')
  })

  it('hides the buyer offer form for seller-only users on marketplace detail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return { ok: true, status: 200, json: async () => ({ id: 1, email: 'seller@example.test', fullName: 'Demo Seller', roles: ['SELLER'], permissions: [] }) }
      if (path === '/api/v1/marketplace/10') return { ok: true, status: 200, json: async () => ({ id: 10, status: 'PUBLISHED', title: 'Fresh Tomatoes', commodity: 'Tomato', variety: 'Desi', grade: 'A', askingPrice: 30, unit: 'KG', availableQuantity: 100, minPurchaseQuantity: 5, harvestDate: '2026-12-10', availableFrom: '2026-12-11', pickupDistrict: 'Eluru', pickupState: 'Andhra Pradesh' }) }
      if (path === '/api/v1/notifications/unread-count') return { ok: true, status: 200, json: async () => ({ unreadCount: 0 }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    renderApp('/marketplace/10')

    expect(await screen.findByRole('heading', { name: 'Fresh Tomatoes' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Make a buyer offer' })).not.toBeInTheDocument()
  })

  it('does not duplicate the Administration nav link for admin workspace and shows profile saved message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return { ok: true, status: 200, json: async () => ({ id: 9, email: 'admin@example.test', fullName: 'Admin User', roles: ['ADMIN'], permissions: [] }) }
      if (path === '/api/v1/auth/csrf') return { ok: true, status: 200, json: async () => ({ token: 'csrf-token' }) }
      if (path === '/api/v1/profile' && (!init?.method || init.method === 'GET')) return { ok: true, status: 200, json: async () => ({ fullName: 'Admin User', phone: '9999999999', addressLine: 'HQ', district: 'Eluru', state: 'Andhra Pradesh', pincode: '534001' }) }
      if (path === '/api/v1/profile' && init?.method === 'PATCH') return { ok: true, status: 200, json: async () => ({ fullName: 'Admin User' }) }
      if (path === '/api/v1/notifications/unread-count') return { ok: true, status: 200, json: async () => ({ unreadCount: 0 }) }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    renderApp('/profile')

    expect(await screen.findByRole('heading', { name: 'Your profile' })).toBeInTheDocument()
    const sidebar = document.querySelector('aside.app-sidebar') as HTMLElement
    expect(within(sidebar).getAllByRole('link', { name: /Administration/i })).toHaveLength(1)

    fireEvent.click(await screen.findByRole('button', { name: 'Save profile' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Profile saved')
  })

  it('waits for commodities before mounting ListingForm in edit mode so commodityId does not reset', async () => {
    let resolveCommodities: ((value: unknown) => void) | undefined
    vi.stubGlobal('fetch', vi.fn().mockImplementation((input: string) => {
      const path = String(input)
      if (path === '/api/v1/auth/me') return Promise.resolve({ ok: true, status: 200, json: async () => ({ id: 1, email: 'seller@example.test', fullName: 'Seller', roles: ['SELLER'], permissions: [] }) })
      if (path === '/api/v1/commodities') {
        return new Promise(resolve => {
          resolveCommodities = resolve
        })
      }
      if (path === '/api/v1/listings/42') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            id: 42,
            commodityId: 2,
            title: 'Red Onions',
            variety: 'Bellary',
            grade: 'A',
            qualityNotes: 'Dry',
            totalQuantity: 100,
            minPurchaseQuantity: 10,
            unit: 'KG',
            askingPrice: 25,
            harvestDate: '2026-12-01',
            availableFrom: '2026-12-02',
            pickupAddress: 'Farm',
            pickupState: 'Andhra Pradesh',
            pickupDistrict: 'Eluru',
            pickupLatitude: 16.7,
            pickupLongitude: 81.1,
          }),
        })
      }
      if (path === '/api/v1/notifications/unread-count') return Promise.resolve({ ok: true, status: 200, json: async () => ({ unreadCount: 0 }) })
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) })
    }))
    renderApp('/listings/42/edit')

    expect(await screen.findByText('Loading listing…')).toBeInTheDocument()
    expect(screen.queryByLabelText('Commodity')).not.toBeInTheDocument()

    resolveCommodities?.({
      ok: true,
      status: 200,
      json: async () => [
        { id: 1, name: 'Banana' },
        { id: 2, name: 'Onion' },
      ],
    })

    const commoditySelect = (await screen.findByLabelText('Commodity')) as HTMLSelectElement
    expect(commoditySelect.value).toBe('2')
  })
})
