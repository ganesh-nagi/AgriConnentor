import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HarvestUrgencyBadge, getHarvestUrgency } from './harvestUrgency'

describe('getHarvestUrgency', () => {
  const fixedNow = new Date(2026, 11, 12, 10, 30, 0) // 2026-12-12 local

  it('returns NONE for null, undefined, empty, or invalid dates', () => {
    expect(getHarvestUrgency(null, fixedNow)).toEqual({
      level: 'NONE',
      daysRemaining: null,
      label: '',
    })
    expect(getHarvestUrgency(undefined, fixedNow)).toEqual({
      level: 'NONE',
      daysRemaining: null,
      label: '',
    })
    expect(getHarvestUrgency('   ', fixedNow)).toEqual({
      level: 'NONE',
      daysRemaining: null,
      label: '',
    })
    expect(getHarvestUrgency('2026-02-30', fixedNow)).toEqual({
      level: 'NONE',
      daysRemaining: null,
      label: '',
    })
    expect(getHarvestUrgency('not-a-date', fixedNow)).toEqual({
      level: 'NONE',
      daysRemaining: null,
      label: '',
    })
  })

  it('returns EXPIRED when saleByDate is before today', () => {
    expect(getHarvestUrgency('2026-12-11', fixedNow)).toEqual({
      level: 'EXPIRED',
      daysRemaining: -1,
      label: 'Sale-by passed',
    })
  })

  it('returns URGENT for 0 to 2 days remaining', () => {
    expect(getHarvestUrgency('2026-12-12', fixedNow)).toEqual({
      level: 'URGENT',
      daysRemaining: 0,
      label: 'Urgent · sell within 0d',
    })
    expect(getHarvestUrgency('2026-12-14', fixedNow)).toEqual({
      level: 'URGENT',
      daysRemaining: 2,
      label: 'Urgent · sell within 2d',
    })
  })

  it('returns SOON for 3 to 5 days remaining', () => {
    expect(getHarvestUrgency('2026-12-15', fixedNow)).toEqual({
      level: 'SOON',
      daysRemaining: 3,
      label: 'Sell soon · 3d left',
    })
    expect(getHarvestUrgency('2026-12-17', fixedNow)).toEqual({
      level: 'SOON',
      daysRemaining: 5,
      label: 'Sell soon · 5d left',
    })
  })

  it('returns FRESH for more than 5 days remaining', () => {
    expect(getHarvestUrgency('2026-12-19', fixedNow)).toEqual({
      level: 'FRESH',
      daysRemaining: 7,
      label: 'Fresh · 7d window',
    })
  })
})

describe('HarvestUrgencyBadge', () => {
  afterEach(() => {
    vi.useRealTimers()
    cleanup()
  })

  it('renders nothing when saleByDate is missing or invalid', () => {
    const { container, rerender } = render(createElement(HarvestUrgencyBadge))
    expect(container).toBeEmptyDOMElement()

    rerender(createElement(HarvestUrgencyBadge, { saleByDate: 12345 }))
    expect(container).toBeEmptyDOMElement()

    rerender(createElement(HarvestUrgencyBadge, { saleByDate: 'invalid-date' }))
    expect(container).toBeEmptyDOMElement()
  })

  it('renders the matching pill class for each urgency tier', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 12, 9, 0, 0))

    const { rerender } = render(
      createElement(HarvestUrgencyBadge, { saleByDate: '2026-12-13' }),
    )
    const urgent = screen.getByText('Urgent · sell within 1d')
    expect(urgent).toHaveClass('urgency-pill', 'urgency-urgent')

    rerender(createElement(HarvestUrgencyBadge, { saleByDate: '2026-12-16' }))
    const soon = screen.getByText('Sell soon · 4d left')
    expect(soon).toHaveClass('urgency-pill', 'urgency-soon')

    rerender(createElement(HarvestUrgencyBadge, { saleByDate: '2026-12-20' }))
    const fresh = screen.getByText('Fresh · 8d window')
    expect(fresh).toHaveClass('urgency-pill', 'urgency-fresh')

    rerender(createElement(HarvestUrgencyBadge, { saleByDate: '2026-12-10' }))
    const expired = screen.getByText('Sale-by passed')
    expect(expired).toHaveClass('urgency-pill', 'urgency-expired')
  })
})
