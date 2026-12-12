import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../lib/api'

export type FreightPayerOption = 'BUYER' | 'SELLER' | 'SPLIT'

export interface OrderFinancialSummary {
  orderId: number | string
  quantity: number
  unit: string
  unitPrice: number
  produceAmount: number
  producePaymentStatus: string
  freightCharge: number | null
  freightPayer: string
  freightPaymentStatus: string
  buyerExpenditure: number
  sellerProceeds: number
  settlementLabel?: string
  simulated?: boolean
}

export interface TransactionEconomicsInput {
  quantityKg: number
  mandiReferencePerKg: number
  intermediaryOfferPerKg: number
  agreedDirectPricePerKg: number
  separateFreight: number
  freightPayer: FreightPayerOption
}

export interface TransactionEconomicsResult {
  farmerGrossSale: number
  sellerFreightShare: number
  buyerFreightShare: number
  farmerNetProceeds: number
  intermediaryTotal: number
  farmerExtraGainVsIntermediary: number
  buyerTotalExpenditure: number
  buyerEffectivePricePerKg: number
  mandiTotal: number
  buyerSavingsVsMandi: number
}

function nonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100
}

function formatInr(value: number, language: string): string {
  return new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value)
}

/**
 * Pure economics calculation for comparing direct farmer-buyer trade against
 * intermediary offers and mandi benchmark prices with separate freight accounting.
 */
export function calculateTransactionEconomics(input: TransactionEconomicsInput): TransactionEconomicsResult {
  const quantity = nonNegative(input.quantityKg)
  const mandiPrice = nonNegative(input.mandiReferencePerKg)
  const intermediaryPrice = nonNegative(input.intermediaryOfferPerKg)
  const directPrice = nonNegative(input.agreedDirectPricePerKg)
  const freight = nonNegative(input.separateFreight)

  const sellerFreightShare =
    input.freightPayer === 'SELLER' ? freight : input.freightPayer === 'SPLIT' ? freight / 2 : 0
  const buyerFreightShare =
    input.freightPayer === 'BUYER' ? freight : input.freightPayer === 'SPLIT' ? freight / 2 : 0

  const farmerGrossSale = roundCurrency(quantity * directPrice)
  const farmerNetProceeds = roundCurrency(farmerGrossSale - sellerFreightShare)
  const intermediaryTotal = roundCurrency(quantity * intermediaryPrice)
  const farmerExtraGainVsIntermediary = roundCurrency(farmerNetProceeds - intermediaryTotal)

  const buyerTotalExpenditure = roundCurrency(farmerGrossSale + buyerFreightShare)
  const buyerEffectivePricePerKg = quantity > 0 ? roundCurrency(buyerTotalExpenditure / quantity) : 0
  const mandiTotal = roundCurrency(quantity * mandiPrice)
  const buyerSavingsVsMandi = roundCurrency(mandiTotal - buyerTotalExpenditure)

  return {
    farmerGrossSale,
    sellerFreightShare: roundCurrency(sellerFreightShare),
    buyerFreightShare: roundCurrency(buyerFreightShare),
    farmerNetProceeds,
    intermediaryTotal,
    farmerExtraGainVsIntermediary,
    buyerTotalExpenditure,
    buyerEffectivePricePerKg,
    mandiTotal,
    buyerSavingsVsMandi,
  }
}

function formatStatusLabel(status: string | null | undefined, t: TFunction): string {
  if (!status || status === 'NOT_CREATED') return t('finance.notCreated', { defaultValue: 'Not created' })
  if (status === 'PENDING') return t('finance.pending', { defaultValue: 'Pending' })
  if (status === 'SIMULATED_PAID') return t('finance.simulatedPaid', { defaultValue: 'Simulated paid' })
  return String(status).toLowerCase().replaceAll('_', ' ')
}

function formatFreightPayerLabel(payer: string | null | undefined, t: TFunction): string {
  if (!payer || payer === 'NOT_APPROVED') return t('finance.payerNotApproved', { defaultValue: 'Not approved yet' })
  if (payer === 'BUYER') return t('finance.payerBuyer', { defaultValue: 'Buyer' })
  if (payer === 'SELLER') return t('finance.payerSeller', { defaultValue: 'Seller' })
  return String(payer)
}

function statusPillStyle(status: string): { background: string; color: string } {
  if (status === 'SIMULATED_PAID') {
    return { background: '#dcfce7', color: '#166534' }
  }
  if (status === 'PENDING') {
    return { background: '#fef3c7', color: '#92400e' }
  }
  return { background: '#eef1ea', color: '#4b5b4f' }
}

/**
 * Fetches and displays the order financial summary with separated produce and freight figures.
 */
export function OrderFinancialSummaryCard({ orderId }: { orderId: string }) {
  const { t, i18n } = useTranslation()
  const query = useQuery({
    queryKey: ['financial-summary', orderId],
    queryFn: () => apiRequest<OrderFinancialSummary>(`/api/v1/orders/${orderId}/financial-summary`),
    enabled: Boolean(orderId),
  })

  const simulatedBannerText =
    query.data?.settlementLabel ||
    t('finance.label', { defaultValue: 'DEMO / SIMULATED — no real money moved' })

  if (query.isPending) {
    return (
      <article className="data-card" aria-busy="true">
        <p>{t('common.loading', { defaultValue: 'Loading…' })}</p>
      </article>
    )
  }

  if (query.error || !query.data) {
    return (
      <article className="data-card" role="alert">
        <p className="form-error">
          {query.error?.message ??
            t('finance.summaryUnavailable', { defaultValue: 'Order financial summary is unavailable.' })}
        </p>
      </article>
    )
  }

  const summary = query.data

  return (
    <article
      className="data-card"
      aria-label={t('finance.orderSummaryTitle', { defaultValue: 'Order financial summary' })}
    >
      <div
        role="note"
        style={{
          padding: '10px 14px',
          marginBottom: '16px',
          borderRadius: '10px',
          border: '1px solid #e2b857',
          background: '#fdf6e2',
          color: '#6b4708',
          fontWeight: 700,
          fontSize: '.86rem',
        }}
      >
        {simulatedBannerText}
      </div>

      <div className="section-title-row" style={{ flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
        <div>
          <span className="status-pill">
            {t('finance.orderBadge', { defaultValue: `Order #${summary.orderId}` })}
          </span>
          <h2 style={{ marginTop: '8px', marginBottom: '4px' }}>
            {t('finance.orderSummaryTitle', { defaultValue: 'Order financial summary' })}
          </h2>
          <p style={{ margin: 0 }}>
            {summary.quantity} {summary.unit} @ {formatInr(Number(summary.unitPrice ?? 0), i18n.language)} /{' '}
            {summary.unit}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <span className="status-pill" style={statusPillStyle(summary.producePaymentStatus)}>
            {t('finance.produceStatusLabel', { defaultValue: 'Produce payment' })}:{' '}
            {formatStatusLabel(summary.producePaymentStatus, t)}
          </span>
          <span className="status-pill" style={statusPillStyle(summary.freightPaymentStatus)}>
            {t('finance.freightStatusLabel', { defaultValue: 'Freight payment' })}:{' '}
            {formatStatusLabel(summary.freightPaymentStatus, t)}
          </span>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-card">
          <span>{t('finance.produceAmount', { defaultValue: 'Produce amount' })}</span>
          <strong>{formatInr(Number(summary.produceAmount ?? 0), i18n.language)}</strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.separateFreightCharge', { defaultValue: 'Separate freight charge' })}</span>
          <strong>
            {summary.freightCharge == null
              ? t('finance.freightNotAgreed', { defaultValue: 'Not agreed yet' })
              : formatInr(Number(summary.freightCharge), i18n.language)}
          </strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.freightPayer', { defaultValue: 'Freight paid by' })}</span>
          <strong>{formatFreightPayerLabel(summary.freightPayer, t)}</strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.buyerTotalExpenditure', { defaultValue: 'Buyer total expenditure' })}</span>
          <strong>{formatInr(Number(summary.buyerExpenditure ?? 0), i18n.language)}</strong>
        </div>

        <div className="metric-card" style={{ background: '#edf5ee', borderColor: '#b7d4bc' }}>
          <span>{t('finance.sellerNetProceeds', { defaultValue: 'Seller net proceeds' })}</span>
          <strong>{formatInr(Number(summary.sellerProceeds ?? 0), i18n.language)}</strong>
        </div>
      </div>
    </article>
  )
}

export interface TransactionEconomicsCalculatorProps {
  initialValues?: Partial<TransactionEconomicsInput>
}

/**
 * Interactive direct-trade economics simulator comparing farmer and buyer outcomes
 * against intermediary offers and mandi benchmark prices.
 */
export function TransactionEconomicsCalculator({ initialValues }: TransactionEconomicsCalculatorProps = {}) {
  const { t, i18n } = useTranslation()

  const [quantityText, setQuantityText] = useState(String(initialValues?.quantityKg ?? 1000))
  const [mandiText, setMandiText] = useState(String(initialValues?.mandiReferencePerKg ?? 32))
  const [intermediaryText, setIntermediaryText] = useState(String(initialValues?.intermediaryOfferPerKg ?? 25))
  const [directPriceText, setDirectPriceText] = useState(String(initialValues?.agreedDirectPricePerKg ?? 29))
  const [freightText, setFreightText] = useState(String(initialValues?.separateFreight ?? 1500))
  const [freightPayer, setFreightPayer] = useState<FreightPayerOption>(initialValues?.freightPayer ?? 'BUYER')

  const economics = useMemo(
    () =>
      calculateTransactionEconomics({
        quantityKg: Number(quantityText) || 0,
        mandiReferencePerKg: Number(mandiText) || 0,
        intermediaryOfferPerKg: Number(intermediaryText) || 0,
        agreedDirectPricePerKg: Number(directPriceText) || 0,
        separateFreight: Number(freightText) || 0,
        freightPayer,
      }),
    [quantityText, mandiText, intermediaryText, directPriceText, freightText, freightPayer],
  )

  const isFarmerGainPositive = economics.farmerExtraGainVsIntermediary > 0
  const isBuyerSavingsPositive = economics.buyerSavingsVsMandi > 0

  return (
    <section
      className="data-card"
      aria-label={t('finance.calculatorTitle', { defaultValue: 'Transaction economics calculator' })}
    >
      <p className="eyebrow eyebrow-muted" style={{ marginBottom: '6px' }}>
        <span />
        {t('finance.calculatorEyebrow', { defaultValue: 'Direct trade simulator' })}
      </p>
      <h2 style={{ marginBottom: '6px' }}>
        {t('finance.calculatorTitle', { defaultValue: 'Transaction economics calculator' })}
      </h2>
      <p style={{ marginBottom: '16px' }}>
        {t('finance.calculatorSubtitle', {
          defaultValue:
            'Compare direct farmer-to-buyer settlement against intermediary offers and mandi reference prices with separate freight.',
        })}
      </p>

      <div className="form-card listing-form" style={{ margin: '0 0 20px' }}>
        <label>
          {t('finance.quantityKg', { defaultValue: 'Quantity (kg)' })}
          <input
            type="number"
            min="0"
            step="1"
            value={quantityText}
            onChange={(event) => setQuantityText(event.target.value)}
          />
        </label>

        <label>
          {t('finance.mandiReferencePrice', { defaultValue: 'Mandi reference (₹/kg)' })}
          <input
            type="number"
            min="0"
            step="0.01"
            value={mandiText}
            onChange={(event) => setMandiText(event.target.value)}
          />
        </label>

        <label>
          {t('finance.intermediaryOfferPrice', { defaultValue: 'Intermediary offer (₹/kg)' })}
          <input
            type="number"
            min="0"
            step="0.01"
            value={intermediaryText}
            onChange={(event) => setIntermediaryText(event.target.value)}
          />
        </label>

        <label>
          {t('finance.agreedDirectPrice', { defaultValue: 'Agreed direct price (₹/kg)' })}
          <input
            type="number"
            min="0"
            step="0.01"
            value={directPriceText}
            onChange={(event) => setDirectPriceText(event.target.value)}
          />
        </label>

        <label>
          {t('finance.separateFreightRupees', { defaultValue: 'Separate freight (₹)' })}
          <input
            type="number"
            min="0"
            step="1"
            value={freightText}
            onChange={(event) => setFreightText(event.target.value)}
          />
        </label>

        <label>
          {t('finance.freightPayerSelect', { defaultValue: 'Freight payer' })}
          <select
            value={freightPayer}
            onChange={(event) => setFreightPayer(event.target.value as FreightPayerOption)}
          >
            <option value="BUYER">{t('finance.payerBuyer', { defaultValue: 'Buyer' })}</option>
            <option value="SELLER">{t('finance.payerSeller', { defaultValue: 'Seller' })}</option>
            <option value="SPLIT">{t('finance.payerSplit', { defaultValue: 'Split (50/50)' })}</option>
          </select>
        </label>
      </div>

      <div className="metric-grid">
        <div className="metric-card">
          <span>{t('finance.farmerGrossSale', { defaultValue: 'Farmer gross sale' })}</span>
          <strong>{formatInr(economics.farmerGrossSale, i18n.language)}</strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.farmerNetProceeds', { defaultValue: 'Farmer net proceeds after freight' })}</span>
          <strong>{formatInr(economics.farmerNetProceeds, i18n.language)}</strong>
        </div>

        <div
          className="metric-card"
          data-positive={isFarmerGainPositive ? 'true' : 'false'}
          style={
            isFarmerGainPositive
              ? { background: '#e6f4ea', borderColor: '#2e7d32', color: '#14532d' }
              : { background: '#fef2f2', borderColor: '#fca5a5', color: '#7f1d1d' }
          }
        >
          <span style={isFarmerGainPositive ? { color: '#166534', fontWeight: 700 } : { color: '#991b1b' }}>
            {t('finance.farmerExtraGain', { defaultValue: 'Farmer extra gain vs. intermediary' })}
          </span>
          <strong style={isFarmerGainPositive ? { color: '#14532d' } : { color: '#7f1d1d' }}>
            {economics.farmerExtraGainVsIntermediary >= 0 ? '+' : ''}
            {formatInr(economics.farmerExtraGainVsIntermediary, i18n.language)}
          </strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.buyerTotalExpenditureCalc', { defaultValue: 'Buyer total expenditure' })}</span>
          <strong>{formatInr(economics.buyerTotalExpenditure, i18n.language)}</strong>
        </div>

        <div className="metric-card">
          <span>{t('finance.buyerEffectivePerKg', { defaultValue: 'Buyer effective price' })}</span>
          <strong>{formatInr(economics.buyerEffectivePricePerKg, i18n.language)} / kg</strong>
        </div>

        <div
          className="metric-card"
          data-positive={isBuyerSavingsPositive ? 'true' : 'false'}
          style={
            isBuyerSavingsPositive
              ? { background: '#e6f4ea', borderColor: '#2e7d32', color: '#14532d' }
              : undefined
          }
        >
          <span style={isBuyerSavingsPositive ? { color: '#166534', fontWeight: 700 } : undefined}>
            {t('finance.buyerSavingsVsMandi', { defaultValue: 'Buyer savings vs. mandi' })}
          </span>
          <strong style={isBuyerSavingsPositive ? { color: '#14532d' } : undefined}>
            {economics.buyerSavingsVsMandi >= 0 ? '+' : ''}
            {formatInr(economics.buyerSavingsVsMandi, i18n.language)}
          </strong>
        </div>
      </div>

      <p
        role="note"
        style={{
          marginTop: '14px',
          marginBottom: 0,
          padding: '10px 12px',
          borderRadius: '8px',
          background: '#f5f7f1',
          color: '#58675b',
          fontSize: '.84rem',
        }}
      >
        {t('finance.calculatorDisclaimer', {
          defaultValue:
            'Illustrative calculator only — excludes applicable taxes, mandi cess, loading, and packaging costs.',
        })}
      </p>
    </section>
  )
}
