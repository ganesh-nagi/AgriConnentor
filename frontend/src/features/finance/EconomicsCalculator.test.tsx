import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../../i18n'
import {
  calculateTransactionEconomics,
  OrderFinancialSummaryCard,
  TransactionEconomicsCalculator,
} from './EconomicsCalculator'

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('calculateTransactionEconomics', () => {
  it('calculates buyer, seller, and split freight economics accurately', () => {
    const buyerPays = calculateTransactionEconomics({
      quantityKg: 1000,
      mandiReferencePerKg: 34,
      intermediaryOfferPerKg: 25,
      agreedDirectPricePerKg: 30,
      separateFreight: 2000,
      freightPayer: 'BUYER',
    })
    expect(buyerPays).toMatchObject({
      farmerGrossSale: 30000,
      farmerNetProceeds: 30000,
      farmerExtraGainVsIntermediary: 5000,
      buyerTotalExpenditure: 32000,
      buyerEffectivePricePerKg: 32,
      buyerSavingsVsMandi: 2000,
    })

    const sellerPays = calculateTransactionEconomics({
      quantityKg: 1000,
      mandiReferencePerKg: 34,
      intermediaryOfferPerKg: 25,
      agreedDirectPricePerKg: 30,
      separateFreight: 2000,
      freightPayer: 'SELLER',
    })
    expect(sellerPays).toMatchObject({
      farmerGrossSale: 30000,
      farmerNetProceeds: 28000,
      farmerExtraGainVsIntermediary: 3000,
      buyerTotalExpenditure: 30000,
      buyerEffectivePricePerKg: 30,
      buyerSavingsVsMandi: 4000,
    })

    const splitPays = calculateTransactionEconomics({
      quantityKg: 1000,
      mandiReferencePerKg: 34,
      intermediaryOfferPerKg: 25,
      agreedDirectPricePerKg: 30,
      separateFreight: 2000,
      freightPayer: 'SPLIT',
    })
    expect(splitPays).toMatchObject({
      farmerGrossSale: 30000,
      farmerNetProceeds: 29000,
      farmerExtraGainVsIntermediary: 4000,
      buyerTotalExpenditure: 31000,
      buyerEffectivePricePerKg: 31,
      buyerSavingsVsMandi: 3000,
    })
  })

  it('guards against zero quantity when computing effective price per kg', () => {
    const result = calculateTransactionEconomics({
      quantityKg: 0,
      mandiReferencePerKg: 30,
      intermediaryOfferPerKg: 24,
      agreedDirectPricePerKg: 28,
      separateFreight: 1000,
      freightPayer: 'BUYER',
    })
    expect(result.buyerEffectivePricePerKg).toBe(0)
    expect(result.buyerTotalExpenditure).toBe(1000)
  })
})

describe('OrderFinancialSummaryCard', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('fetches order financial summary and renders separated produce, freight, status pills, and demo banner', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        orderId: 42,
        quantity: 500,
        unit: 'KG',
        unitPrice: 30,
        produceAmount: 15000,
        producePaymentStatus: 'SIMULATED_PAID',
        freightCharge: 1800,
        freightPayer: 'BUYER',
        freightPaymentStatus: 'PENDING',
        buyerExpenditure: 16800,
        sellerProceeds: 15000,
        settlementLabel: 'DEMO / SIMULATED — no real money moved',
        simulated: true,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    renderWithQuery(<OrderFinancialSummaryCard orderId="42" />)

    expect(await screen.findByText('DEMO / SIMULATED — no real money moved')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/orders/42/financial-summary',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
    expect(screen.getByText('Produce payment: Simulated paid')).toBeInTheDocument()
    expect(screen.getByText('Freight payment: Pending')).toBeInTheDocument()
    expect(screen.getByText('Buyer')).toBeInTheDocument()
    expect(screen.getByText('₹1,800.00')).toBeInTheDocument()
    expect(screen.getByText('₹16,800.00')).toBeInTheDocument()
    expect(screen.getAllByText('₹15,000.00')).toHaveLength(2)
  })

  it('shows not agreed state when freight is unset and renders error alert on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            orderId: 43,
            quantity: 200,
            unit: 'KG',
            unitPrice: 25,
            produceAmount: 5000,
            producePaymentStatus: 'PENDING',
            freightCharge: null,
            freightPayer: 'NOT_APPROVED',
            freightPaymentStatus: 'NOT_CREATED',
            buyerExpenditure: 5000,
            sellerProceeds: 5000,
            settlementLabel: 'DEMO / SIMULATED — no real money moved',
            simulated: true,
          }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          json: async () => ({ detail: 'Order financial summary not found' }),
        }),
    )

    renderWithQuery(<OrderFinancialSummaryCard orderId="43" />)
    expect(await screen.findByText('Not agreed yet')).toBeInTheDocument()
    expect(screen.getByText('Not approved yet')).toBeInTheDocument()
    expect(screen.getByText('Freight payment: Not available yet')).toBeInTheDocument()

    renderWithQuery(<OrderFinancialSummaryCard orderId="999" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Order financial summary not found')
  })
})

describe('TransactionEconomicsCalculator', () => {
  afterEach(() => {
    cleanup()
  })

  it('recalculates live economics and highlights positive farmer gain in green', () => {
    render(
      <TransactionEconomicsCalculator
        initialValues={{
          quantityKg: 500,
          mandiReferencePerKg: 35,
          intermediaryOfferPerKg: 24,
          agreedDirectPricePerKg: 30,
          separateFreight: 1000,
          freightPayer: 'BUYER',
        }}
      />,
    )

    expect(screen.getAllByText('₹15,000.00')).toHaveLength(2)
    expect(screen.getByText('+₹3,000.00')).toBeInTheDocument()
    expect(screen.getByText('₹16,000.00')).toBeInTheDocument()
    expect(screen.getByText('₹32.00 / kg')).toBeInTheDocument()
    expect(screen.getByText('+₹1,500.00')).toBeInTheDocument()

    const gainLabel = screen.getByText('Farmer extra gain vs. intermediary')
    expect(gainLabel.closest('[data-positive]')).toHaveAttribute('data-positive', 'true')

    fireEvent.change(screen.getByLabelText('Freight payer'), { target: { value: 'SPLIT' } })
    expect(screen.getByText('₹14,500.00')).toBeInTheDocument()
    expect(screen.getByText('+₹2,500.00')).toBeInTheDocument()
    expect(screen.getByText('₹15,500.00')).toBeInTheDocument()
    expect(screen.getByText('₹31.00 / kg')).toBeInTheDocument()

    // Lower direct price below intermediary offer so gain becomes negative
    fireEvent.change(screen.getByLabelText('Agreed direct price (₹/kg)'), { target: { value: '20' } })
    expect(gainLabel.closest('[data-positive]')).toHaveAttribute('data-positive', 'false')
    expect(screen.getByText(/illustrative calculator only/i)).toBeInTheDocument()
  })
})
