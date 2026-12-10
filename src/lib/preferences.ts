import { DEFAULT_LINES, parseLines, type LineId } from './spending/chart-lines'
import { DEFAULT_PERIOD } from './spending/periods'
import { periodSchema, type Period } from './spending/schema'

const PREFS_KEY = 'orora.prefs'

/** The transactions table's page sizes; the first is the default. */
export const ROWS_PER_PAGE_OPTIONS = [10, 25, 50] as const
export type RowsPerPage = (typeof ROWS_PER_PAGE_OPTIONS)[number]

export type Preferences = {
  defaultPeriod: Period
  /** The single-key N shortcut for adding; WCAG 2.1.4 needs an off switch. */
  shortcuts: boolean
  rowsPerPage: RowsPerPage
  /** Line ids and category keys only, never goal names or amounts. */
  chartLines: LineId[]
}

export const PREFERENCE_DEFAULTS: Preferences = { defaultPeriod: DEFAULT_PERIOD, shortcuts: true, rowsPerPage: 10, chartLines: [...DEFAULT_LINES] }
const listeners = new Set<() => void>()
let cached: Preferences | null = null

export function readPreferences(): Preferences {
  if (cached) return cached
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>
    const period = periodSchema.safeParse(raw.defaultPeriod)
    cached = {
      defaultPeriod: period.success ? period.data : PREFERENCE_DEFAULTS.defaultPeriod,
      shortcuts: typeof raw.shortcuts === 'boolean' ? raw.shortcuts : PREFERENCE_DEFAULTS.shortcuts,
      rowsPerPage: ROWS_PER_PAGE_OPTIONS.find((option) => option === raw.rowsPerPage) ?? PREFERENCE_DEFAULTS.rowsPerPage,
      chartLines: parseLines(raw.chartLines),
    }
  } catch {
    cached = PREFERENCE_DEFAULTS
  }
  return cached
}

export function setPreferences(changes: Partial<Preferences>) {
  cached = { ...readPreferences(), ...changes }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(cached))
  } catch {
    // Blocked storage: the choice lasts for this visit.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeToPreferences(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
