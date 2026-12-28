import type { Terms } from './agreement'

// Keep the original day across shorter months and leap years.
export function periodEnd(start: string, interval: Terms['interval'], anchor: number) {
  if (interval === 'free') throw new Error('No paid period for a free plan')
  const d = new Date(start)
  d.setUTCMonth(d.getUTCMonth() + (interval === 'year' ? 12 : 1) + 1, 0)
  d.setUTCDate(Math.min(anchor, d.getUTCDate()))
  return d.toISOString()
}

export function subscriptionRate(
  country: string,
  sender: { country: string | null; defaultVatRateBasisPoints: number },
  configured?: string
) {
  const rates = JSON.parse(configured || '{}')
  const rate = country === sender.country ? sender.defaultVatRateBasisPoints : rates?.[country]
  return /^[A-Z]{2}$/.test(country) && Number.isInteger(rate) && rate >= 0 && rate <= 10000 ? Number(rate) : undefined
}
