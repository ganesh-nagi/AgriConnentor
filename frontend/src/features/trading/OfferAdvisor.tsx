import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

export type OfferSortOption = 'revenueDesc' | 'priceDesc' | 'quantityDesc' | 'deliveryAsc'

export interface OfferCandidate {
  id: string | number
  buyerName: string
  requestedQuantity: number
  offeredPrice: number
  potentialRevenue?: number
  requiredDeliveryDate?: string | null
  expiresAt?: string | null
  status: string
  createdAt?: string | null
}

export interface OfferCombinationRecommendation {
  selectedOffers: OfferCandidate[]
  selectedOfferIds: Array<string | number>
  selectedBuyerNames: string[]
  totalAllocatedQuantity: number
  remainingQuantity: number
  weightedAveragePrice: number
  totalProjectedRevenue: number
  algorithm: 'exact' | 'greedy'
}

export interface OfferAdvisorProps {
  offers: OfferCandidate[]
  availableQuantity: number
  unit?: string
  sortBy?: OfferSortOption
  onSortChange?: (sort: OfferSortOption) => void
  onSelectOffer?: (offer: OfferCandidate) => void
}

const EXACT_SEARCH_LIMIT = 20
const MILLI_SCALE = 1000
const EPSILON = 1e-9

function toMilliUnits(quantity: number): number {
  return Math.round(quantity * MILLI_SCALE)
}

function fromMilliUnits(milliUnits: number): number {
  return milliUnits / MILLI_SCALE
}

function offerRevenue(offer: OfferCandidate): number {
  if (typeof offer.potentialRevenue === 'number' && Number.isFinite(offer.potentialRevenue) && offer.potentialRevenue >= 0) {
    return offer.potentialRevenue
  }
  return offer.requestedQuantity * offer.offeredPrice
}

function formatInr(value: number, language: string): string {
  return new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value)
}

function formatQuantity(value: number, language: string): string {
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: 3,
  }).format(value)
}

/**
 * Deterministic offer sorting helper for farmer comparison views.
 */
export function sortOffers(offers: OfferCandidate[], sortBy: OfferSortOption): OfferCandidate[] {
  return [...offers].sort((a, b) => {
    if (sortBy === 'revenueDesc') {
      const diff = offerRevenue(b) - offerRevenue(a)
      if (Math.abs(diff) > EPSILON) return diff
    } else if (sortBy === 'priceDesc') {
      const diff = b.offeredPrice - a.offeredPrice
      if (Math.abs(diff) > EPSILON) return diff
    } else if (sortBy === 'quantityDesc') {
      const diff = b.requestedQuantity - a.requestedQuantity
      if (Math.abs(diff) > EPSILON) return diff
    } else if (sortBy === 'deliveryAsc') {
      const dateA = a.requiredDeliveryDate ? Date.parse(a.requiredDeliveryDate) : Number.POSITIVE_INFINITY
      const dateB = b.requiredDeliveryDate ? Date.parse(b.requiredDeliveryDate) : Number.POSITIVE_INFINITY
      const safeA = Number.isFinite(dateA) ? dateA : Number.POSITIVE_INFINITY
      const safeB = Number.isFinite(dateB) ? dateB : Number.POSITIVE_INFINITY
      if (safeA !== safeB) return safeA - safeB
    }
    const revenueDiff = offerRevenue(b) - offerRevenue(a)
    if (Math.abs(revenueDiff) > EPSILON) return revenueDiff
    return String(a.id).localeCompare(String(b.id))
  })
}

interface IndexedOffer {
  offer: OfferCandidate
  originalIndex: number
  qtyMilli: number
  revenue: number
  density: number
}

function buildResult(
  chosen: IndexedOffer[],
  availableMilli: number,
  algorithm: 'exact' | 'greedy',
): OfferCombinationRecommendation {
  const ordered = [...chosen].sort((a, b) => a.originalIndex - b.originalIndex)
  const selectedOffers = ordered.map((item) => item.offer)
  const totalAllocatedMilli = ordered.reduce((sum, item) => sum + item.qtyMilli, 0)
  const totalAllocatedQuantity = fromMilliUnits(totalAllocatedMilli)
  const remainingQuantity = fromMilliUnits(Math.max(0, availableMilli - totalAllocatedMilli))
  const totalProjectedRevenue = Math.round(ordered.reduce((sum, item) => sum + item.revenue, 0) * 100) / 100
  const weightedAveragePrice =
    totalAllocatedQuantity > 0
      ? Math.round((totalProjectedRevenue / totalAllocatedQuantity) * 100) / 100
      : 0

  return {
    selectedOffers,
    selectedOfferIds: selectedOffers.map((offer) => offer.id),
    selectedBuyerNames: selectedOffers.map((offer) => offer.buyerName),
    totalAllocatedQuantity,
    remainingQuantity,
    weightedAveragePrice,
    totalProjectedRevenue,
    algorithm,
  }
}

function solveExactBranchAndBound(items: IndexedOffer[], availableMilli: number): IndexedOffer[] {
  const n = items.length
  let bestRevenue = -1
  let bestAllocatedMilli = -1
  let bestIndices: number[] = []

  const fractionalUpperBound = (startIndex: number, remainingMilli: number): number => {
    let rem = remainingMilli
    let bound = 0
    for (let i = startIndex; i < n && rem > 0; i += 1) {
      const item = items[i]
      if (item.qtyMilli <= rem) {
        bound += item.revenue
        rem -= item.qtyMilli
      } else {
        bound += (rem / item.qtyMilli) * item.revenue
        rem = 0
      }
    }
    return bound
  }

  const currentSelection: number[] = []

  const dfs = (index: number, remainingMilli: number, currentRevenue: number, currentAllocatedMilli: number) => {
    if (
      currentRevenue > bestRevenue + EPSILON ||
      (Math.abs(currentRevenue - bestRevenue) <= EPSILON && currentAllocatedMilli > bestAllocatedMilli)
    ) {
      bestRevenue = currentRevenue
      bestAllocatedMilli = currentAllocatedMilli
      bestIndices = [...currentSelection]
    }

    if (index >= n || remainingMilli <= 0) return

    const optimisticTotal = currentRevenue + fractionalUpperBound(index, remainingMilli)
    if (optimisticTotal < bestRevenue - EPSILON) return

    const item = items[index]
    if (item.qtyMilli <= remainingMilli) {
      currentSelection.push(index)
      dfs(
        index + 1,
        remainingMilli - item.qtyMilli,
        currentRevenue + item.revenue,
        currentAllocatedMilli + item.qtyMilli,
      )
      currentSelection.pop()
    }

    dfs(index + 1, remainingMilli, currentRevenue, currentAllocatedMilli)
  }

  dfs(0, availableMilli, 0, 0)
  return bestIndices.map((idx) => items[idx])
}

function runGreedyPass(sortedItems: IndexedOffer[], availableMilli: number): { chosen: IndexedOffer[]; revenue: number; allocatedMilli: number } {
  let remaining = availableMilli
  let revenue = 0
  let allocatedMilli = 0
  const chosen: IndexedOffer[] = []
  for (const item of sortedItems) {
    if (item.qtyMilli <= remaining) {
      chosen.push(item)
      remaining -= item.qtyMilli
      revenue += item.revenue
      allocatedMilli += item.qtyMilli
    }
  }
  return { chosen, revenue, allocatedMilli }
}

/**
 * Deterministic farmer decision-support recommender: finds the subset of SUBMITTED
 * offers that maximizes total produce revenue without exceeding availableQuantity.
 * Uses exact branch-and-bound for up to 20 eligible offers and a greedy fallback above 20.
 * Never mutates state or auto-confirms offers.
 */
export function recommendOfferCombination(
  offers: OfferCandidate[],
  availableQuantity: number,
): OfferCombinationRecommendation {
  const safeAvailable = Number.isFinite(availableQuantity) && availableQuantity > 0 ? availableQuantity : 0
  const availableMilli = Math.max(0, toMilliUnits(safeAvailable))

  if (availableMilli <= 0 || offers.length === 0) {
    return buildResult([], availableMilli, 'exact')
  }

  const nowMs = Date.now()
  const eligible: IndexedOffer[] = []
  offers.forEach((offer, originalIndex) => {
    if (offer.status !== 'SUBMITTED') return
    if (offer.expiresAt) {
      const expiresMs = Date.parse(offer.expiresAt)
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) return
    }
    if (!Number.isFinite(offer.requestedQuantity) || offer.requestedQuantity <= 0) return
    if (!Number.isFinite(offer.offeredPrice) || offer.offeredPrice <= 0) return
    const qtyMilli = toMilliUnits(offer.requestedQuantity)
    if (qtyMilli <= 0 || qtyMilli > availableMilli) return
    const revenue = offerRevenue(offer)
    if (!Number.isFinite(revenue) || revenue <= 0) return
    eligible.push({
      offer,
      originalIndex,
      qtyMilli,
      revenue,
      density: revenue / qtyMilli,
    })
  })

  if (eligible.length === 0) {
    return buildResult([], availableMilli, 'exact')
  }

  const byDensity = [...eligible].sort((a, b) => {
    if (Math.abs(b.density - a.density) > EPSILON) return b.density - a.density
    if (Math.abs(b.revenue - a.revenue) > EPSILON) return b.revenue - a.revenue
    if (b.qtyMilli !== a.qtyMilli) return b.qtyMilli - a.qtyMilli
    return String(a.offer.id).localeCompare(String(b.offer.id))
  })

  if (byDensity.length <= EXACT_SEARCH_LIMIT) {
    const optimal = solveExactBranchAndBound(byDensity, availableMilli)
    return buildResult(optimal, availableMilli, 'exact')
  }

  const byRevenue = [...eligible].sort((a, b) => {
    if (Math.abs(b.revenue - a.revenue) > EPSILON) return b.revenue - a.revenue
    if (Math.abs(b.density - a.density) > EPSILON) return b.density - a.density
    return String(a.offer.id).localeCompare(String(b.offer.id))
  })

  const densityPass = runGreedyPass(byDensity, availableMilli)
  const revenuePass = runGreedyPass(byRevenue, availableMilli)

  const bestPass =
    revenuePass.revenue > densityPass.revenue + EPSILON ||
    (Math.abs(revenuePass.revenue - densityPass.revenue) <= EPSILON &&
      revenuePass.allocatedMilli > densityPass.allocatedMilli)
      ? revenuePass
      : densityPass

  return buildResult(bestPass.chosen, availableMilli, 'greedy')
}

/**
 * Offer comparison and best-combination decision-support panel for farmers.
 */
export function OfferAdvisor({
  offers,
  availableQuantity,
  unit = 'KG',
  sortBy,
  onSortChange,
  onSelectOffer,
}: OfferAdvisorProps) {
  const { t, i18n } = useTranslation()
  const [internalSort, setInternalSort] = useState<OfferSortOption>('revenueDesc')
  const activeSort = sortBy ?? internalSort

  const recommendation = useMemo(
    () => recommendOfferCombination(offers, availableQuantity),
    [offers, availableQuantity],
  )

  const sortedOffers = useMemo(() => sortOffers(offers, activeSort), [offers, activeSort])
  const selectedIdSet = useMemo(
    () => new Set(recommendation.selectedOfferIds.map((id) => String(id))),
    [recommendation.selectedOfferIds],
  )

  const handleSortChange = (nextSort: OfferSortOption) => {
    if (sortBy === undefined) {
      setInternalSort(nextSort)
    }
    onSortChange?.(nextSort)
  }

  return (
    <section
      className="data-card"
      aria-label={t('trading.offerAdvisorLabel', { defaultValue: 'Offer comparison and best-combination advisor' })}
    >
      <div className="section-title-row" style={{ flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
        <div>
          <p className="eyebrow eyebrow-muted" style={{ marginBottom: '6px' }}>
            <span />
            {t('trading.advisorEyebrow', { defaultValue: 'Farmer decision support' })}
          </p>
          <h2 style={{ margin: 0 }}>
            {t('trading.advisorTitle', { defaultValue: 'Offer advisor & best combination' })}
          </h2>
        </div>

        <label style={{ display: 'grid', gap: '6px', color: '#304838', fontSize: '.9rem', fontWeight: 600 }}>
          <span>{t('trading.sortOffers', { defaultValue: 'Sort offers' })}</span>
          <select
            value={activeSort}
            onChange={(event) => handleSortChange(event.target.value as OfferSortOption)}
            style={{
              minHeight: '42px',
              padding: '8px 12px',
              border: '1px solid #cbd5c9',
              borderRadius: '9px',
              background: '#fff',
              color: '#20372a',
              font: 'inherit',
            }}
          >
            <option value="revenueDesc">
              {t('trading.sortRevenueDesc', { defaultValue: 'Highest total revenue' })}
            </option>
            <option value="priceDesc">
              {t('trading.sortPriceDesc', { defaultValue: 'Highest price per unit' })}
            </option>
            <option value="quantityDesc">
              {t('trading.sortQuantityDesc', { defaultValue: 'Largest quantity' })}
            </option>
            <option value="deliveryAsc">
              {t('trading.sortDeliveryAsc', { defaultValue: 'Earliest delivery date' })}
            </option>
          </select>
        </label>
      </div>

      <div
        className="market-reference"
        role="region"
        aria-label={t('trading.recommendedCombination', { defaultValue: 'Recommended best combination' })}
        style={{
          borderLeftColor: '#174c35',
          background: '#f2f7f1',
          padding: '16px',
          marginBottom: '18px',
        }}
      >
        <div className="section-title-row" style={{ flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
          <strong style={{ color: '#123c2b', fontSize: '1.05rem' }}>
            {t('trading.recommendedCombination', { defaultValue: 'Recommended best combination' })}
          </strong>
          <span className="status-pill">
            {t('trading.advisoryOnlyBadge', { defaultValue: 'Advisory only — no auto-confirmation' })}
          </span>
        </div>

        {recommendation.selectedOffers.length > 0 ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              {recommendation.selectedOffers.map((offer) => (
                <span
                  key={String(offer.id)}
                  className="status-pill"
                  style={{ background: '#dcebd9', color: '#123c2b', fontWeight: 650 }}
                >
                  {offer.buyerName} · {formatQuantity(offer.requestedQuantity, i18n.language)} {unit} @{' '}
                  {formatInr(offer.offeredPrice, i18n.language)}
                </span>
              ))}
            </div>

            <div className="metric-grid" style={{ margin: '12px 0 8px' }}>
              <div className="metric-card">
                <span>{t('trading.selectedBuyers', { defaultValue: 'Selected buyers' })}</span>
                <strong>{recommendation.selectedBuyerNames.join(', ')}</strong>
              </div>
              <div className="metric-card">
                <span>{t('trading.allocatedQuantity', { defaultValue: 'Total allocated' })}</span>
                <strong>
                  {formatQuantity(recommendation.totalAllocatedQuantity, i18n.language)} {unit}
                </strong>
              </div>
              <div className="metric-card">
                <span>{t('trading.remainingStock', { defaultValue: 'Remaining stock' })}</span>
                <strong>
                  {formatQuantity(recommendation.remainingQuantity, i18n.language)} {unit}
                </strong>
              </div>
              <div className="metric-card">
                <span>{t('trading.weightedAvgPrice', { defaultValue: 'Weighted average price' })}</span>
                <strong>
                  {formatInr(recommendation.weightedAveragePrice, i18n.language)} / {unit}
                </strong>
              </div>
              <div className="metric-card">
                <span>{t('trading.projectedRevenue', { defaultValue: 'Total projected revenue' })}</span>
                <strong>{formatInr(recommendation.totalProjectedRevenue, i18n.language)}</strong>
              </div>
            </div>
          </>
        ) : (
          <p style={{ margin: '6px 0 0', color: '#465746' }}>
            {t('trading.noFeasibleCombination', {
              defaultValue: 'No submitted offers currently fit within the available stock.',
            })}
          </p>
        )}

        <small style={{ display: 'block', marginTop: '8px', color: '#58675b' }}>
          {t('trading.advisorDisclaimer', {
            defaultValue:
              'Decision support only: review buyer terms and shortlist offers manually. Nothing is reserved or confirmed automatically.',
          })}
        </small>
      </div>

      {sortedOffers.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('trading.buyer', { defaultValue: 'Buyer' })}</th>
                <th>{t('trading.offerStatus', { defaultValue: 'Status' })}</th>
                <th>{t('trading.requestedQuantity', { defaultValue: 'Quantity' })}</th>
                <th>{t('trading.offeredPrice', { defaultValue: 'Price / unit' })}</th>
                <th>{t('trading.potentialRevenue', { defaultValue: 'Potential revenue' })}</th>
                <th>{t('trading.deliveryDate', { defaultValue: 'Required delivery' })}</th>
                <th>{t('trading.advisorPick', { defaultValue: 'Advisor' })}</th>
              </tr>
            </thead>
            <tbody>
              {sortedOffers.map((offer) => {
                const isRecommended = selectedIdSet.has(String(offer.id))
                return (
                  <tr
                    key={String(offer.id)}
                    style={isRecommended ? { background: '#f2f7f1' } : undefined}
                  >
                    <td>
                      <strong style={{ color: '#20372a' }}>{offer.buyerName}</strong>
                    </td>
                    <td>
                      <span className="status-pill">{offer.status}</span>
                    </td>
                    <td>
                      {formatQuantity(offer.requestedQuantity, i18n.language)} {unit}
                    </td>
                    <td>{formatInr(offer.offeredPrice, i18n.language)}</td>
                    <td>{formatInr(offerRevenue(offer), i18n.language)}</td>
                    <td>
                      {offer.requiredDeliveryDate ||
                        t('trading.flexibleDelivery', { defaultValue: 'Flexible' })}
                    </td>
                    <td>
                      {isRecommended ? (
                        <span
                          className="status-pill"
                          style={{ background: '#174c35', color: '#fff', fontWeight: 700 }}
                        >
                          {t('trading.recommendedTag', { defaultValue: 'Recommended' })}
                        </span>
                      ) : (
                        <span>—</span>
                      )}
                      {onSelectOffer && offer.status === 'SUBMITTED' && (
                        <button
                          type="button"
                          className="button button-outline"
                          style={{ marginLeft: '8px', padding: '6px 10px', fontSize: '.78rem' }}
                          onClick={() => onSelectOffer(offer)}
                        >
                          {t('trading.reviewOffer', { defaultValue: 'Review' })}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <p>
            {t('trading.noOffersToCompare', {
              defaultValue: 'No buyer offers available to compare yet.',
            })}
          </p>
        </div>
      )}
    </section>
  )
}
