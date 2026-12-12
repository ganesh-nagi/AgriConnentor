import { createElement } from 'react'

export type HarvestUrgencyLevel = 'EXPIRED' | 'URGENT' | 'SOON' | 'FRESH' | 'NONE'

export interface HarvestUrgencyResult {
  level: HarvestUrgencyLevel
  daysRemaining: number | null
  label: string
}

const MS_PER_DAY = 86_400_000
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseUtcCalendarDayMs(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(trimmed)
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1])
    const month = Number(dateOnlyMatch[2])
    const day = Number(dateOnlyMatch[3])
    const utcMs = Date.UTC(year, month - 1, day)
    const check = new Date(utcMs)
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null
    }
    return utcMs
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
}

/**
 * Computes post-harvest sale-by urgency relative to the current calendar day.
 */
export function getHarvestUrgency(
  saleByDate: string | null | undefined,
  now: Date = new Date(),
): HarvestUrgencyResult {
  if (typeof saleByDate !== 'string') {
    return { level: 'NONE', daysRemaining: null, label: '' }
  }

  const targetDayMs = parseUtcCalendarDayMs(saleByDate)
  if (targetDayMs === null || Number.isNaN(now.getTime())) {
    return { level: 'NONE', daysRemaining: null, label: '' }
  }

  const todayDayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const daysRemaining = Math.round((targetDayMs - todayDayMs) / MS_PER_DAY)

  if (daysRemaining < 0) {
    return { level: 'EXPIRED', daysRemaining, label: 'Sale-by passed' }
  }
  if (daysRemaining <= 2) {
    return {
      level: 'URGENT',
      daysRemaining,
      label: `Urgent · sell within ${daysRemaining}d`,
    }
  }
  if (daysRemaining <= 5) {
    return {
      level: 'SOON',
      daysRemaining,
      label: `Sell soon · ${daysRemaining}d left`,
    }
  }
  return {
    level: 'FRESH',
    daysRemaining,
    label: `Fresh · ${daysRemaining}d window`,
  }
}

const URGENCY_CLASS_BY_LEVEL: Record<Exclude<HarvestUrgencyLevel, 'NONE'>, string> = {
  URGENT: 'urgency-pill urgency-urgent',
  SOON: 'urgency-pill urgency-soon',
  FRESH: 'urgency-pill urgency-fresh',
  EXPIRED: 'urgency-pill urgency-expired',
}

/**
 * Renders a compact pill badge communicating post-harvest sale-by urgency.
 */
export function HarvestUrgencyBadge({ saleByDate }: { saleByDate?: unknown }) {
  const normalized = typeof saleByDate === 'string' ? saleByDate : null
  const urgency = getHarvestUrgency(normalized)

  if (urgency.level === 'NONE') {
    return null
  }

  return createElement(
    'span',
    {
      className: URGENCY_CLASS_BY_LEVEL[urgency.level],
      'data-urgency': urgency.level.toLowerCase(),
    },
    urgency.label,
  )
}
