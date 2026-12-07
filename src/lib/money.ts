// Money is integer cents. Computed amounts round half away from zero (roundCents); allowances
// round down and amounts to put aside round up, so following either is always safe.

export const CURRENCY = 'ZAR'
export const LOCALE = 'en-ZA'

/** The true minus sign (U+2212), which lines up with + in figures. */
export const MINUS = '−'

/** R 100 000 000: the largest amount a form takes by default. */
export const MAX_AMOUNT_CENTS = 100_000_000 * 100

const exactFmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY })
// minimumFractionDigits is spelled out: engines disagree on its default once maximumFractionDigits
// is set (older V8, as in Node 22 and Chrome before 2025, wrote "R 13,0K" and "R 0,0").
const wholeFmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, minimumFractionDigits: 0, maximumFractionDigits: 0 })
const compactFmt = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: CURRENCY,
  notation: 'compact',
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
})
const percentFmt = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const countFmt = new Intl.NumberFormat(LOCALE)

/* --------------------------------------------------------------- rounding */

/** Clears binary noise (1234.4999999999998 is really 1234.5) before rounding. */
const settle = (value: number) => Number(value.toPrecision(15))

/** −0 becomes 0, so nothing ever prints as "−R 0". */
const unsign = (value: number) => (Object.is(value, -0) ? 0 : value)

/** To whole cents, half away from zero (−2,5 → −3) as banks round; never Math.round on money. */
export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0
  const size = Math.round(Math.abs(settle(value)))
  return unsign(value < 0 ? -size : size)
}

/** For an allowance to spend from, so following it never overspends. A step of 100 is whole rands. */
export function roundDownCents(value: number, step = 1): number {
  if (!Number.isFinite(value)) return 0
  return unsign(Math.floor(settle(value / step)) * step)
}

/** For an amount to put aside, so following it never falls short. A step of 100 is whole rands. */
export function roundUpCents(value: number, step = 1): number {
  if (!Number.isFinite(value)) return 0
  return unsign(Math.ceil(settle(value / step)) * step)
}

/** Cents rounded to whole rands (still in cents), half away from zero. */
export const roundToRand = (cents: number) => roundCents(cents / 100) * 100

export const randsToCents = (rands: number) => roundCents(rands * 100)

/* ------------------------------------------------------------- formatting */

/** Puts the sign in front of the currency with a true minus: −R 720,82. */
function signed(cents: number, format: (rands: number) => string, plus = false) {
  if (cents === 0) return format(0)
  const text = format(Math.abs(cents) / 100)
  return cents < 0 ? `${MINUS}${text}` : plus ? `+${text}` : text
}

/** R 1 234,56, to the cent; −R 720,82 when negative. */
export const formatMoney = (cents: number) => signed(roundCents(cents), (rands) => exactFmt.format(rands))

/** R 1 235, whole rands rounded half away from zero; for headlines, axes and estimates. */
export const formatMoneyWhole = (cents: number) => signed(roundToRand(cents), (rands) => wholeFmt.format(rands))

/** Whole rands, but cents when it would read "R 0" without being nothing (R 0,30). */
export const formatMoneyWholeOrCents = (cents: number) =>
  roundCents(cents) !== 0 && roundToRand(cents) === 0 ? formatMoney(cents) : formatMoneyWhole(cents)

/** R 12,9K, for axis ticks and tight labels. */
export const formatMoneyCompact = (cents: number) => signed(roundToRand(cents), (rands) => compactFmt.format(rands))

/** +R 38 500,00 for money in; −R 120,00 for money out; R 0,00 for nothing. */
export const formatSignedMoney = (cents: number) => signed(roundCents(cents), (rands) => exactFmt.format(rands), true)

/** +R 38 500 / −R 120, whole rands, for summaries of money in and out. */
export const formatSignedMoneyWhole = (cents: number) => signed(roundToRand(cents), (rands) => wholeFmt.format(rands), true)

/** 23% (ratio 0.23). Pass an absolute value when the sign is shown separately. */
export const formatPercent = (ratio: number) => percentFmt.format(ratio)

export const formatCount = (value: number) => countFmt.format(value)

/* ------------------------------------------------------------------ input */

export type MoneyParse = { cents: number | null; error?: string }

export type MoneyParseOptions = {
  /** Largest amount allowed, in cents. Defaults to R 100 000 000. */
  max?: number
  /** Whether R 0 is a valid answer (a starting balance can be nothing yet). */
  allowZero?: boolean
  /** Whether an empty field is an error; an optional amount leaves it out. */
  required?: boolean
}

const GROUP_SPACE = /[\s   '’]/g
const MINUSES = /^[-−–—(]|[-−–—)]$/
const DIGITS = /^\d+$/

const TOO_PRECISE = 'Amounts go to the cent, so two decimals at most.'
const NOT_A_NUMBER = 'Use numbers only, like 250 or 99,95.'

// One comma or point is the decimal mark (1,5 is R 1,50); when both appear, or one repeats,
// the earlier ones group thousands (1 234,56 · 1,234.56 · 1.234,56 · 1,234,567).
function splitAmount(text: string): { rands: string; cents: string } | { error: string } | null {
  let body = text.trim()
  if (body === '') return null
  // A pasted "R 250" or "ZAR 250" is fine; the field already says rands.
  body = body.replace(/^\+/, '').replace(/^(zar|r)\s*/i, '').replace(GROUP_SPACE, '')
  if (body === '') return null
  if (MINUSES.test(body)) return { error: 'Leave out the minus sign, just the amount.' }
  if (/[^\d.,]/.test(body)) return { error: NOT_A_NUMBER }

  const marks = body.match(/[.,]/g) ?? []
  if (marks.length === 0) return { rands: body, cents: '' }

  const last = Math.max(body.lastIndexOf(','), body.lastIndexOf('.'))
  const mark = body[last]
  const sameMarks = marks.every((m) => m === mark)
  // One kind of mark, more than once: they group thousands (1,234,567), no decimals.
  const decimalAt = sameMarks && marks.length > 1 ? -1 : last
  const integer = decimalAt === -1 ? body : body.slice(0, decimalAt)
  const fraction = decimalAt === -1 ? '' : body.slice(decimalAt + 1)

  if (fraction.length > 2 && DIGITS.test(fraction)) return { error: TOO_PRECISE }
  if (fraction !== '' && !DIGITS.test(fraction)) return { error: 'Use one comma or point for the cents, like 1 234,56.' }

  const groups = integer.split(/[.,]/)
  if (groups.length > 1) {
    const groupMark = integer.match(/[.,]/)?.[0]
    const tidy =
      integer.split('').every((c) => c === groupMark || /\d/.test(c)) &&
      /^\d{1,3}$/.test(groups[0] ?? '') &&
      groups.slice(1).every((g) => /^\d{3}$/.test(g))
    if (!tidy) return { error: 'Check the commas and points, like 1 234,56.' }
  }
  const rands = groups.join('')
  if (rands === '' && fraction === '') return { error: NOT_A_NUMBER }
  return { rands, cents: fraction }
}

/** Exact cents straight from the digits, no floating point: "1 234,56" → 123456, "0,5" → 50. */
export function parseMoneyInput(text: string, options: MoneyParseOptions = {}): MoneyParse {
  const { max = MAX_AMOUNT_CENTS, allowZero = false, required = true } = options
  const split = splitAmount(text)
  if (split === null) return required ? { cents: null, error: 'Enter an amount.' } : { cents: null }
  if ('error' in split) return { cents: null, error: split.error }

  const rands = split.rands.replace(/^0+(?=\d)/, '')
  // Longer than this is far past any limit; it also keeps the sums below exact.
  if (rands.length > 13) return { cents: null, error: `Keep it to ${formatMoneyWhole(max)} or less.` }
  const cents = Number(rands || '0') * 100 + Number(split.cents.padEnd(2, '0'))

  if (cents === 0 && !allowZero) return { cents: null, error: 'Enter an amount above R 0.' }
  if (cents > max) return { cents: null, error: `Keep it to ${formatMoneyWhole(max)} or less.` }
  return { cents }
}

/** No upper limit, so callers can word their own; prefer parseMoneyInput, which explains errors. */
export function parseRandsToCents(input: string): number | null {
  return parseMoneyInput(input, { max: Number.MAX_SAFE_INTEGER }).cents
}

/** Cents as the text an amount field holds: 1 234,50 (no currency, plain spaces). */
export function formatMoneyInput(cents: number): string {
  const size = Math.abs(roundCents(cents))
  const rands = String(Math.floor(size / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${rands},${String(size % 100).padStart(2, '0')}`
}

/* ----------------------------------------------------- typing in a field */

/** Most rand digits a field holds; past R 100 000 000 the error says so. */
const MAX_RAND_DIGITS = 13

export type MoneyEdit = {
  text: string
  caret: number
  /** Whether anything typed or pasted was left out. */
  filtered: boolean
}

// Filters only what was just added, so the rest stays put and the caret moves back by what was
// dropped. A whole formatted amount pasted in (R 1 234,56) is read and tidied, keeping its meaning.
export function sanitizeMoneyEdit(next: string, previous: string, caret: number = next.length): MoneyEdit {
  if (next === previous) return { text: next, caret, filtered: false }

  // What changed: the same start and end, with something inserted between.
  let start = 0
  while (start < next.length && start < previous.length && next[start] === previous[start]) start++
  let end = 0
  while (
    end < next.length - start &&
    end < previous.length - start &&
    next[next.length - 1 - end] === previous[previous.length - 1 - end]
  )
    end++
  const before = next.slice(0, start)
  const added = next.slice(start, next.length - end)
  const after = next.slice(next.length - end)

  if (added === '') return { text: next, caret, filtered: false }

  // A whole formatted amount pasted over the field: read it, keep its meaning.
  if (before.trim() === '' && after.trim() === '' && /[^\d]/.test(added)) {
    const read = parseMoneyInput(added, { allowZero: true, max: Number.MAX_SAFE_INTEGER })
    if (read.cents !== null && /[\s.,]/.test(added.trim())) {
      const tidy = /[.,]\d{1,2}\s*$/.test(added.trim()) ? formatMoneyInput(read.cents) : formatMoneyInput(read.cents).replace(/,00$/, '')
      return { text: tidy, caret: tidy.length, filtered: false }
    }
  }

  const hasMark = (s: string) => /[.,]/.test(s)
  let markAllowed = !hasMark(before) && !hasMark(after)
  // Digits already after the decimal mark (from before the edit).
  const digitsAfterMark = (s: string) => {
    const at = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
    return at === -1 ? 0 : s.slice(at + 1).replace(/\D/g, '').length
  }

  let kept = ''
  let markInBefore = hasMark(before)
  let decimals = markInBefore ? digitsAfterMark(before) : 0
  const afterDigits = after.replace(/\D/g, '').length
  const afterHasMark = hasMark(after)
  const randDigits = (before.split(/[.,]/)[0] ?? '').replace(/\D/g, '').length
  let rands = randDigits + (afterHasMark ? (after.split(/[.,]/)[0] ?? '').replace(/\D/g, '').length : 0)
  if (!markInBefore && !afterHasMark) rands += afterDigits

  for (const ch of added) {
    if (/\d/.test(ch)) {
      if (markInBefore) {
        // After the mark: two decimals at most, counting what follows.
        if (decimals + afterDigits >= 2) continue
        decimals++
      } else {
        if (rands >= MAX_RAND_DIGITS) continue
        rands++
      }
      kept += ch
    } else if ((ch === ',' || ch === '.') && markAllowed) {
      // A mark only goes where two digits or fewer would follow it.
      if (afterDigits > 2) continue
      markAllowed = false
      markInBefore = true
      decimals = 0
      kept += ch
    }
  }

  const text = before + kept + after
  const removed = added.length - kept.length
  const caretAt = Math.max(before.length, Math.min(text.length, caret - removed))
  return { text, caret: caretAt, filtered: removed > 0 }
}

export function sanitizeMoneyTyping(next: string, previous: string): string {
  return sanitizeMoneyEdit(next, previous).text
}

/** On blur: groups thousands and shows cents (1234,5 → 1 234,50); non-amounts stay as typed. */
export function tidyMoneyInput(text: string): string {
  if (text.trim() === '') return ''
  const read = parseMoneyInput(text, { allowZero: true, max: Number.MAX_SAFE_INTEGER })
  return read.cents === null ? text : formatMoneyInput(read.cents)
}
