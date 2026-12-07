// In its own module, so hot-reloading the provider never re-creates the context object.
import { createContext } from 'react'

/** Where a question came from, for analytics: the nav, the small panel's opener, a note on the overview, or ORORA's read. */
export type AskSource = 'nav' | 'widget' | 'insight' | 'read'

export type AskOroraContextValue = {
  /** The ask-orora flag and the customer's AI mode are both on. */
  enabled: boolean
  /** The account may have ORORA's AI (the flag), even if the customer has turned it off. */
  available: boolean
  /** Opens the small panel over the page (on the Ask page, stays there); with a question, asks it straight away. */
  ask: (question?: string, from?: AskSource) => void
  /** The small panel is open; never on the Ask page. */
  panelOpen: boolean
  closePanel: () => void
  /** Carries the conversation over to the Ask page. */
  expand: () => void
  onAskPage: boolean
  /** Starts downloading the chat before it's opened. */
  preload: () => void
  /** Starts the conversation without a question (the Ask page, opened directly). */
  start: () => void
  /** The Ask page's or the panel's element, or null while the conversation isn't on screen. */
  setSlot: (element: HTMLElement | null) => void
}

export const AskOroraContext = createContext<AskOroraContextValue | null>(null)
