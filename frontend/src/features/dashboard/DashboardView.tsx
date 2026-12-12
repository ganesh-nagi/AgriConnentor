import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { apiRequest } from '../../lib/api'

export type DashboardWorkspace = 'seller' | 'buyer' | 'transporter'

export interface DashboardMetricsSectionProps {
  workspace: DashboardWorkspace
  userId: number
}

interface MetricSpec {
  key: string
  labelKey: string
  detailKey: string
  icon: string
}

type DashboardMetricsPayload = Record<string, unknown>

const METRIC_SPECS: Record<DashboardWorkspace, readonly MetricSpec[]> = {
  seller: [
    { key: 'activeListings', labelKey: 'dashboard.activeListings', detailKey: 'dashboard.activeListingsHint', icon: '◉' },
    { key: 'pendingOffers', labelKey: 'dashboard.pendingOffers', detailKey: 'dashboard.pendingOffersHint', icon: '≋' },
    { key: 'agreementsToConfirm', labelKey: 'dashboard.agreementsToConfirm', detailKey: 'dashboard.agreementsHint', icon: '✓' },
    { key: 'salesOrders', labelKey: 'dashboard.salesOrders', detailKey: 'dashboard.ordersHint', icon: '▤' },
    { key: 'paymentsDue', labelKey: 'dashboard.paymentsDue', detailKey: 'dashboard.paymentHint', icon: '₹' },
  ],
  buyer: [
    { key: 'submittedOffers', labelKey: 'dashboard.submittedOffers', detailKey: 'dashboard.offersHint', icon: '≋' },
    { key: 'activeReservations', labelKey: 'dashboard.activeReservations', detailKey: 'dashboard.reservationsHint', icon: '◉' },
    { key: 'agreementsToConfirm', labelKey: 'dashboard.agreementsToConfirm', detailKey: 'dashboard.agreementsHint', icon: '✓' },
    { key: 'purchases', labelKey: 'dashboard.purchases', detailKey: 'dashboard.ordersHint', icon: '▤' },
    { key: 'activeDeliveries', labelKey: 'dashboard.activeDeliveries', detailKey: 'dashboard.deliveryHint', icon: '➜' },
    { key: 'paymentsDue', labelKey: 'dashboard.paymentsDue', detailKey: 'dashboard.paymentHint', icon: '₹' },
  ],
  transporter: [
    { key: 'vehicles', labelKey: 'dashboard.vehicles', detailKey: 'dashboard.vehicleHint', icon: '▣' },
    { key: 'vehiclesAvailable', labelKey: 'dashboard.vehiclesAvailable', detailKey: 'dashboard.availableVehicleHint', icon: '✓' },
    { key: 'assignmentsToReview', labelKey: 'dashboard.assignmentsToReview', detailKey: 'dashboard.assignmentHint', icon: '≋' },
    { key: 'activeDeliveries', labelKey: 'dashboard.activeDeliveries', detailKey: 'dashboard.deliveryHint', icon: '➜' },
    { key: 'completedDeliveries', labelKey: 'dashboard.completedDeliveries', detailKey: 'dashboard.completedHint', icon: '✓' },
    { key: 'freightDue', labelKey: 'dashboard.freightDue', detailKey: 'dashboard.freightHint', icon: '₹' },
  ],
}

function formatMetricValue(value: unknown, language: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toLocaleString(language)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed.toLocaleString(language)
    }
  }
  return '—'
}

/**
 * Renders workspace dashboard metric cards backed by a single server-computed dashboard summary request.
 */
export function DashboardMetricsSection({ workspace, userId }: DashboardMetricsSectionProps) {
  const { t, i18n } = useTranslation()
  const path = `/api/v1/dashboard/${workspace}`
  const query = useQuery({
    queryKey: ['dashboard-metrics', workspace, userId],
    queryFn: () => apiRequest<DashboardMetricsPayload>(path),
  })

  if (query.isPending) {
    return (
      <section className="metric-grid dashboard-metrics" aria-label={t('dashboard.businessSummary')} aria-busy="true">
        <p role="status">{t('dashboard.loading')}</p>
      </section>
    )
  }

  if (query.error || !query.data) {
    const message = query.error instanceof Error ? query.error.message : t('common.retry')
    return (
      <section className="metric-grid dashboard-metrics" aria-label={t('dashboard.businessSummary')}>
        <p className="form-error" role="alert">{message}</p>
      </section>
    )
  }

  const specs = METRIC_SPECS[workspace]
  const data = query.data

  return (
    <section className="metric-grid dashboard-metrics" aria-label={t('dashboard.businessSummary')}>
      {specs.map((spec) => (
        <article className="dashboard-stat" key={spec.labelKey}>
          <span className="stat-icon" aria-hidden="true">{spec.icon}</span>
          <span className="stat-label">{t(spec.labelKey)}</span>
          <strong>{formatMetricValue(data[spec.key], i18n.language)}</strong>
          <small>{t(spec.detailKey)}</small>
        </article>
      ))}
    </section>
  )
}
