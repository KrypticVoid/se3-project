import { useSyncExternalStore } from 'react'
import { DEFAULT_PERIOD } from './spending/periods'
import { periodSchema, type Period } from './spending/schema'

// Per-device conveniences that don't need to follow the customer around:
// kept in localStorage, read defensively (storage can be blocked or empty).

const KEY = 'orora.prefs'

/** `shortcuts`: the single-key N shortcut for adding a transaction (WCAG 2.1.4 needs an off switch). */
export type Preferences = { defaultPeriod: Period; shortcuts: boolean }

const DEFAULTS: Preferences = { defaultPeriod: DEFAULT_PERIOD, shortcuts: true }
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
