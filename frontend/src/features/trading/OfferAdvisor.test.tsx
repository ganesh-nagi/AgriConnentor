import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import {
  OfferAdvisor,
  recommendOfferCombination,
  sortOffers,
  type OfferCandidate,
} from './OfferAdvisor'

describe('recommendOfferCombination', () => {
  it('picks the revenue-maximizing subset over naive price-greedy without overselling', () => {
    const offers: OfferCandidate[] = [
      { id: 1, buyerName: 'Buyer Alpha', requestedQuantity: 60, offeredPrice: 30, status: 'SUBMITTED' },
      { id: 2, buyerName: 'Buyer Beta', requestedQuantity: 50, offeredPrice: 28, status: 'SUBMITTED' },
      { id: 3, buyerName: 'Buyer Gamma', requestedQuantity: 50, offeredPrice: 27, status: 'SUBMITTED' },
    ]

    const result = recommendOfferCombination(offers, 100)

    expect(result.algorithm).toBe('exact')
    expect(result.selectedBuyerNames).toEqual(['Buyer Beta', 'Buyer Gamma'])
    expect(result.totalAllocatedQuantity).toBe(100)
    expect(result.remainingQuantity).toBe(0)
    expect(result.totalProjectedRevenue).toBe(2750)
    expect(result.weightedAveragePrice).toBe(27.5)
  })

  it('ignores non-SUBMITTED offers and prevents overselling with decimal quantities', () => {
    const offers: OfferCandidate[] = [
      { id: 10, buyerName: 'Reserved Buyer', requestedQuantity: 10, offeredPrice: 99, status: 'RESERVED' },
      { id: 11, buyerName: 'Declined Buyer', requestedQuantity: 5, offeredPrice: 90, status: 'DECLINED' },
      { id: 12, buyerName: 'Oversized Buyer', requestedQuantity: 10.6, offeredPrice: 60, status: 'SUBMITTED' },
      { id: 13, buyerName: 'Exact Fit A', requestedQuantity: 4.2, offeredPrice: 40, status: 'SUBMITTED' },
      { id: 14, buyerName: 'Exact Fit B', requestedQuantity: 6.3, offeredPrice: 35, status: 'SUBMITTED' },
    ]

    const result = recommendOfferCombination(offers, 10.5)

    expect(result.selectedOfferIds).toEqual([13, 14])
    expect(result.totalAllocatedQuantity).toBe(10.5)
    expect(result.remainingQuantity).toBe(0)
    expect(result.totalProjectedRevenue).toBe(388.5)
    expect(result.weightedAveragePrice).toBe(37)
  })

  it('returns an empty recommendation when available quantity is zero or no offer fits', () => {
    const offers: OfferCandidate[] = [
      { id: 1, buyerName: 'Too Large', requestedQuantity: 120, offeredPrice: 45, status: 'SUBMITTED' },
    ]

    expect(recommendOfferCombination(offers, 100)).toMatchObject({
      selectedOffers: [],
      totalAllocatedQuantity: 0,
      remainingQuantity: 100,
      weightedAveragePrice: 0,
      totalProjectedRevenue: 0,
    })

    expect(recommendOfferCombination(offers, 0)).toMatchObject({
      selectedOffers: [],
      totalAllocatedQuantity: 0,
      remainingQuantity: 0,
      totalProjectedRevenue: 0,
    })
  })

  it('uses deterministic greedy fallback above 20 submitted offers and never oversells', () => {
    const offers: OfferCandidate[] = Array.from({ length: 24 }, (_, idx) => ({
      id: idx + 1,
      buyerName: `Buyer ${idx + 1}`,
      requestedQuantity: 15,
      offeredPrice: 20 + idx,
      status: 'SUBMITTED',
    }))

    const result = recommendOfferCombination(offers, 100)

    expect(result.algorithm).toBe('greedy')
    expect(result.totalAllocatedQuantity).toBeLessThanOrEqual(100)
    expect(result.totalAllocatedQuantity).toBe(90)
    expect(result.remainingQuantity).toBe(10)
    // Highest 6 offers: prices 43, 42, 41, 40, 39, 38 -> sum = 243 * 15 = 3645
    expect(result.totalProjectedRevenue).toBe(3645)
  })

  it('sorts offers deterministically across all sort modes', () => {
    const offers: OfferCandidate[] = [
      { id: 'a', buyerName: 'A', requestedQuantity: 50, offeredPrice: 40, requiredDeliveryDate: '2026-12-20', status: 'SUBMITTED' },
      { id: 'b', buyerName: 'B', requestedQuantity: 120, offeredPrice: 30, requiredDeliveryDate: '2026-12-15', status: 'SUBMITTED' },
      { id: 'c', buyerName: 'C', requestedQuantity: 30, offeredPrice: 55, status: 'SUBMITTED' },
    ]

    expect(sortOffers(offers, 'revenueDesc').map((o) => o.id)).toEqual(['b', 'a', 'c'])
    expect(sortOffers(offers, 'priceDesc').map((o) => o.id)).toEqual(['c', 'a', 'b'])
    expect(sortOffers(offers, 'quantityDesc').map((o) => o.id)).toEqual(['b', 'a', 'c'])
    expect(sortOffers(offers, 'deliveryAsc').map((o) => o.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('OfferAdvisor component', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders recommended combination summary and fires sort selector callback', () => {
    const onSortChange = vi.fn()
    const offers: OfferCandidate[] = [
      { id: 1, buyerName: 'Kaveri Traders', requestedQuantity: 60, offeredPrice: 30, requiredDeliveryDate: '2026-12-20', status: 'SUBMITTED' },
      { id: 2, buyerName: 'Godavari Fresh', requestedQuantity: 50, offeredPrice: 28, requiredDeliveryDate: '2026-12-16', status: 'SUBMITTED' },
      { id: 3, buyerName: 'Krishna Mart', requestedQuantity: 50, offeredPrice: 27, requiredDeliveryDate: '2026-12-18', status: 'SUBMITTED' },
    ]

    render(<OfferAdvisor offers={offers} availableQuantity={100} unit="KG" onSortChange={onSortChange} />)

    const panel = screen.getByRole('region', { name: 'Recommended best combination' })
    expect(within(panel).getByText('Godavari Fresh, Krishna Mart')).toBeInTheDocument()
    expect(within(panel).getByText('100 KG')).toBeInTheDocument()
    expect(within(panel).getByText('0 KG')).toBeInTheDocument()
    expect(within(panel).getByText('₹27.50 / KG')).toBeInTheDocument()
    expect(within(panel).getByText('₹2,750.00')).toBeInTheDocument()
    expect(screen.getByText(/Advisory only — no auto-confirmation/i)).toBeInTheDocument()

    const sortSelect = screen.getByLabelText('Sort offers')
    fireEvent.change(sortSelect, { target: { value: 'priceDesc' } })
    expect(onSortChange).toHaveBeenCalledWith('priceDesc')

    const rows = screen.getAllByRole('row')
    // Header + 3 data rows; priceDesc puts Kaveri Traders (₹30) first
    expect(rows[1]).toHaveTextContent('Kaveri Traders')
    expect(rows[2]).toHaveTextContent('Godavari Fresh')
    expect(rows[3]).toHaveTextContent('Krishna Mart')
  })
})
