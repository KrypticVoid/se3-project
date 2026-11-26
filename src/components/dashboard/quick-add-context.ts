// Only the context lives here. Editing the provider's file during development
// hot-reloads that file, and a context created there would be re-created with
// it, leaving components that already re-rendered looking for a provider that
// isn't on the page. In its own module the context object never changes.
import { createContext } from 'react'

export type QuickAddKind = 'spent' | 'received' | 'saved' | 'debt'

/** Towards the goal (saved more, paid debt off) or away from it (took savings out, borrowed more). */
export type Direction = 'toward' | 'away'

/** Open the form already pointed at something, e.g. "Add money" on a goal. */
export type QuickAddPreset = { kind?: QuickAddKind; goalId?: string; direction?: Direction }

export const QuickAddContext = createContext<{ openQuickAdd: (preset?: QuickAddPreset) => void } | null>(null)
