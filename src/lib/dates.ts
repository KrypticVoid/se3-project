import { z } from 'zod'
import { LOCALE } from './money'

// Calendar dates as 'YYYY-MM-DD' strings. All arithmetic runs in UTC on
// midnight timestamps, so server and browser agree regardless of time zone.

export type IsoDate = string
export type MonthKey = string

/** A real calendar date: 2026-02-30 and 2026-13-01 are rejected, not rolled over. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'Not a real date')
export const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM')

/** Whether a form's date value is a real calendar date (a date input gives '' while it's half typed). */
export const isIsoDate = (value: string) => isoDateSchema.safeParse(value).success

/**
 * Whether a date input holds something the browser can't read as a date yet
 * (a day and month typed but no year): its value is '' either way, so only
 * the input itself can tell an unfinished date from an empty one.
 */
export const dateInputUnfinished = (input: Element | RadioNodeList | null | undefined) =>
  typeof HTMLInputElement !== 'undefined' && input instanceof HTMLInputElement && input.validity.badInput

export type DateRange = { from: IsoDate; to: IsoDate }

const DAY_MS = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

export const toDate = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`)
export const toIso = (date: Date): IsoDate => date.toISOString().slice(0, 10)

/** Today in the viewer's own time zone. */
export function todayIso(now = new Date()): IsoDate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const addDays = (iso: IsoDate, days: number) => toIso(new Date(toDate(iso).getTime() + days * DAY_MS))

export const daysInMonth = (year: number, monthIndex: number) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()

/** Moves by whole months, clamping the day (31 Mar − 1 month = 28 Feb). */
export function addMonths(iso: IsoDate, months: number): IsoDate {
  const d = toDate(iso)
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1))
  const day = Math.min(d.getUTCDate(), daysInMonth(target.getUTCFullYear(), target.getUTCMonth()))
  return toIso(new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), day)))
}

export const startOfMonth = (iso: IsoDate) => `${iso.slice(0, 7)}-01`

export function endOfMonth(iso: IsoDate): IsoDate {
  const d = toDate(iso)
  return toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)))
}

export const monthKey = (iso: IsoDate): MonthKey => iso.slice(0, 7)

/** Inclusive day count. */
export const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS) + 1

/** 0 = Monday … 6 = Sunday. */
export const weekday = (iso: IsoDate) => (toDate(iso).getUTCDay() + 6) % 7

export const isWeekend = (iso: IsoDate) => weekday(iso) >= 5

export const dayOfMonth = (iso: IsoDate) => Number(iso.slice(8, 10))

export const inRange = (iso: IsoDate, range: DateRange) => iso >= range.from && iso <= range.to

/** Month keys from the month of `from` through the month of `to`, oldest first. */
export function monthsBetween(from: IsoDate, to: IsoDate): MonthKey[] {
  const months: MonthKey[] = []
  for (let cursor = startOfMonth(from); cursor <= to; cursor = addMonths(cursor, 1)) months.push(monthKey(cursor))
  return months
}

const utc = { timeZone: 'UTC' } as const
/**
 * Days are written the British way ("1 Dec 2026", "Tue 1 Dec"): same order as
 * South Africa's, but en-ZA's data pads the day ("01 Dec"), which reads like a
 * form field rather than a sentence. Months and money stay en-ZA.
 */
const DAY_LOCALE = 'en-GB'
const dayFmt = new Intl.DateTimeFormat(DAY_LOCALE, { ...utc, day: 'numeric', month: 'short' })
const dayYearFmt = new Intl.DateTimeFormat(DAY_LOCALE, { ...utc, day: 'numeric', month: 'short', year: 'numeric' })
const weekdayFmt = new Intl.DateTimeFormat(DAY_LOCALE, { ...utc, weekday: 'short', day: 'numeric', month: 'short' })
const monthFmt = new Intl.DateTimeFormat(LOCALE, { ...utc, month: 'short' })
const monthYearFmt = new Intl.DateTimeFormat(LOCALE, { ...utc, month: 'long', year: 'numeric' })
const monthShortYearFmt = new Intl.DateTimeFormat(LOCALE, { ...utc, month: 'short', year: 'numeric' })
const monthNameFmt = new Intl.DateTimeFormat(LOCALE, { ...utc, month: 'long' })

/** 3 Nov */
export const formatDay = (iso: IsoDate) => dayFmt.format(toDate(iso))
/** 3 Nov 2026 */
export const formatDayYear = (iso: IsoDate) => dayYearFmt.format(toDate(iso))
/** Tue, 3 Nov */
export const formatWeekday = (iso: IsoDate) => weekdayFmt.format(toDate(iso))
/** Sept */
export const formatMonthShort = (month: MonthKey) => monthFmt.format(toDate(`${month}-01`))
/** September 2026 */
export const formatMonthLong = (month: MonthKey) => monthYearFmt.format(toDate(`${month}-01`))
/** Mar 2027: a month further out, where the year matters but the day would be false precision. */
export const formatMonthYearShort = (month: MonthKey) => monthShortYearFmt.format(toDate(`${month}-01`))
/** November: a month inside a sentence that already says the year. */
export const formatMonthName = (month: MonthKey) => monthNameFmt.format(toDate(`${month}-01`))

/** "1 Dec 2026", "1 – 26 Nov 2026", "Aug – Oct 2026" or "Dec 2025 – Nov 2026". */
export function formatRange({ from, to }: DateRange): string {
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const fullMonths = from === startOfMonth(from) && to === endOfMonth(to)
  if (fullMonths) {
    if (monthKey(from) === monthKey(to)) return formatMonthLong(monthKey(from))
    return sameYear
      ? `${monthFmt.format(toDate(from))} – ${monthShortYearFmt.format(toDate(to))}`
      : `${monthShortYearFmt.format(toDate(from))} – ${monthShortYearFmt.format(toDate(to))}`
  }
  if (from === to) return formatDayYear(to)
  if (monthKey(from) === monthKey(to)) return `${dayOfMonth(from)} – ${formatDayYear(to)}`
  return sameYear ? `${formatDay(from)} – ${formatDayYear(to)}` : `${formatDayYear(from)} – ${formatDayYear(to)}`
}

/** "just now", "5 minutes ago", "yesterday". */
export function formatRelativeTime(isoTimestamp: string, now = Date.now()): string {
  const seconds = Math.round((new Date(isoTimestamp).getTime() - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 45) return 'just now'
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour')
  return rtf.format(Math.round(seconds / 86_400), 'day')
}
