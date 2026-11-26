// Money is always integer cents (minor units) so sums never drift.
// Formatting is the only place cents become rands.

export const CURRENCY = 'ZAR'
export const LOCALE = 'en-ZA'

const exact = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY })
const whole = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: CURRENCY,
  notation: 'compact',
  maximumFractionDigits: 1,
})
const percent = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const count = new Intl.NumberFormat(LOCALE)

/** R 1 234,56 */
export const formatMoney = (cents: number) => exact.format(cents / 100)

/** R 1 235 */
export const formatMoneyWhole = (cents: number) => whole.format(Math.round(cents / 100))

/** R 12,9K, for axis ticks and tight labels. */
export const formatMoneyCompact = (cents: number) => compact.format(cents / 100)

/** +R 38 500,00 for money in; −R 120,00 for money out. */
export function formatSignedMoney(cents: number) {
  return cents > 0 ? `+${exact.format(cents / 100)}` : exact.format(cents / 100)
}

/** 23% (ratio 0.23). Pass an absolute value when the sign is shown separately. */
export const formatPercent = (ratio: number) => percent.format(ratio)

export const formatCount = (value: number) => count.format(value)

/** Rands typed in a form ("1 250,50" or "1250.5") to cents, or null if it isn't a number. */
export function parseRandsToCents(input: string): number | null {
  const normalised = input.replace(/[\s R]/g, '').replace(',', '.')
  if (normalised === '') return null
  if (!/^\d+(\.\d{0,2})?$/.test(normalised)) return null
  return Math.round(Number(normalised) * 100)
}
