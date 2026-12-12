import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import i18n from '../../i18n'
import { DashboardMetricsSection, type DashboardWorkspace } from './DashboardView'

function renderDashboardMetrics(workspace: DashboardWorkspace, userId = 1) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <DashboardMetricsSection workspace={workspace} userId={userId} />
    </QueryClientProvider>,
  )
}

function getStatCardValue(label: string): string {
  const labelElement = screen.getByText(label)
  const card = labelElement.closest('article.dashboard-stat')
  if (!card) throw new Error(`Missing .dashboard-stat card for ${label}`)
  const valueElement = within(card as HTMLElement).getByText((_text, element) => element?.tagName === 'STRONG')
  return valueElement.textContent ?? ''
}

describe('DashboardMetricsSection', () => {
  afterEach(async () => {
    cleanup()
    vi.unstubAllGlobals()
    await i18n.changeLanguage('en')
  })

  it('renders seller metric cards from a single /api/v1/dashboard/seller request without N+1 queries', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        role: 'SELLER',
        activeListings: 4,
        totalListings: 7,
        pendingOffers: 3,
        agreementsToConfirm: 2,
        salesOrders: 5,
        paymentsDue: 0,
        grossSalesAmount: 18500.5,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = renderDashboardMetrics('seller', 10)

    expect(screen.getByRole('status')).toHaveTextContent('Loading your activity…')
    expect(await screen.findByText('Active produce')).toBeInTheDocument()

    const grid = container.querySelector('section.metric-grid.dashboard-metrics')
    expect(grid).toBeInTheDocument()
    expect(container.querySelectorAll('article.dashboard-stat')).toHaveLength(5)

    expect(getStatCardValue('Active produce')).toBe('4')
    expect(getStatCardValue('Offers to review')).toBe('3')
    expect(getStatCardValue('Agreements to confirm')).toBe('2')
    expect(getStatCardValue('Sales orders')).toBe('5')
    expect(getStatCardValue('Payments due')).toBe('0')
    expect(screen.queryByText('—')).not.toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard/seller', expect.any(Object))
  })

  it('renders buyer metric cards from /api/v1/dashboard/buyer', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        role: 'BUYER',
        message: 'Your buyer workspace is ready.',
        availableListings: 19,
        submittedOffers: 6,
        activeReservations: 2,
        agreementsToConfirm: 1,
        purchases: 8,
        activeDeliveries: 3,
        paymentsDue: 4,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = renderDashboardMetrics('buyer', 20)

    expect(await screen.findByText('Offers awaiting a seller')).toBeInTheDocument()
    expect(container.querySelectorAll('article.dashboard-stat')).toHaveLength(6)

    expect(getStatCardValue('Offers awaiting a seller')).toBe('6')
    expect(getStatCardValue('Reserved produce')).toBe('2')
    expect(getStatCardValue('Agreements to confirm')).toBe('1')
    expect(getStatCardValue('Purchase orders')).toBe('8')
    expect(getStatCardValue('Active deliveries')).toBe('3')
    expect(getStatCardValue('Payments due')).toBe('4')
    expect(screen.queryByText('—')).not.toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard/buyer', expect.any(Object))
  })

  it('renders transporter metric cards from /api/v1/dashboard/transporter', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        role: 'TRANSPORTER',
        message: 'Transporter profile workspace',
        availabilityStatus: 'AVAILABLE',
        vehicles: 5,
        vehiclesAvailable: 4,
        assignmentsToReview: 2,
        activeDeliveries: 3,
        completedDeliveries: 11,
        freightDue: 1,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const { container } = renderDashboardMetrics('transporter', 30)

    expect(await screen.findByText('My vehicles')).toBeInTheDocument()
    expect(container.querySelectorAll('article.dashboard-stat')).toHaveLength(6)

    expect(getStatCardValue('My vehicles')).toBe('5')
    expect(getStatCardValue('Available vehicles')).toBe('4')
    expect(getStatCardValue('Requests to review')).toBe('2')
    expect(getStatCardValue('Active deliveries')).toBe('3')
    expect(getStatCardValue('Completed deliveries')).toBe('11')
    expect(getStatCardValue('Freight payments due')).toBe('1')
    expect(screen.queryByText('—')).not.toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard/transporter', expect.any(Object))
  })

  it('renders an alert without stale dashes when the dashboard request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Unable to load dashboard summary' }),
    }))

    renderDashboardMetrics('seller', 99)

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to load dashboard summary')
    })
    expect(screen.queryByText('—')).not.toBeInTheDocument()
  })
})
