import { useSyncExternalStore } from 'react'
import { DEFAULT_LINES, parseLines, type LineId } from './spending/lines'
import { DEFAULT_PERIOD } from './spending/periods'
import { periodSchema, type Period } from './spending/schema'

// Per-device conveniences that don't need to follow the customer around:
// kept in localStorage, read defensively (storage can be blocked or empty).

const KEY = 'orora.prefs'

/** How many transactions a page of the table shows; a short page by default, so the list doesn't run off the screen. */
export const ROWS_PER_PAGE = [10, 25, 50] as const
export type RowsPerPage = (typeof ROWS_PER_PAGE)[number]

/**
 * `shortcuts`: the single-key N shortcut for adding a transaction (WCAG 2.1.4 needs an off switch).
 * `rowsPerPage`: the transactions table's page size, as last chosen under the table.
 * `chartLines`: what the overview chart follows (all spending, food, a debt…), as last chosen in its heading.
 *   Line ids and category keys only, never goal names or amounts.
 * The AI choices aren't here: they're per account and follow it (src/lib/ai/mode-store.ts).
 */
export type Preferences = {
  defaultPeriod: Period
  shortcuts: boolean
  rowsPerPage: RowsPerPage
  chartLines: LineId[]
}

const DEFAULTS: Preferences = { defaultPeriod: DEFAULT_PERIOD, shortcuts: true, rowsPerPage: 10, chartLines: [...DEFAULT_LINES] }
const listeners = new Set<() => void>()
let cached: Preferences | null = null

function read(): Preferences {
  if (cached) return cached
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    const period = periodSchema.safeParse(raw.defaultPeriod)
    cached = {
      defaultPeriod: period.success ? period.data : DEFAULTS.defaultPeriod,
      shortcuts: typeof raw.shortcuts === 'boolean' ? raw.shortcuts : DEFAULTS.shortcuts,
      rowsPerPage: ROWS_PER_PAGE.find((n) => n === raw.rowsPerPage) ?? DEFAULTS.rowsPerPage,
      chartLines: parseLines(raw.chartLines),
    }
  } catch {
    cached = DEFAULTS
  }
  return cached
}

export function setPreferences(changes: Partial<Preferences>) {
  cached = { ...read(), ...changes }
  try {
    localStorage.setItem(KEY, JSON.stringify(cached))
  } catch {
    // Blocked storage: the choice lasts for this visit.
  }
  listeners.forEach((listener) => listener())
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read,
    () => DEFAULTS,
  )
}
