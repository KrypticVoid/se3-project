// In its own module, so hot-reloading the provider never re-creates the context object.
import { createContext } from 'react'

export type QuickAddKind = 'spent' | 'received' | 'saved' | 'debt'

/** Towards the goal (saved more, paid debt off) or away from it (took savings out, borrowed more). */
export type Direction = 'toward' | 'away'

/** Opens the form already pointed at something, e.g. "Add money" on a goal. */
export type QuickAddPreset = { kind?: QuickAddKind; goalId?: string; direction?: Direction }

export type OpenedPreset = QuickAddPreset & {
  nonce: number
  /** Opened with the N key: no need to teach it. */
  viaKey?: boolean
}

export const QuickAddContext = createContext<{ openQuickAdd: (preset?: QuickAddPreset) => void } | null>(null)
