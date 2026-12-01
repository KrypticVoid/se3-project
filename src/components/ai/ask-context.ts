// Only the context lives here, so hot-reloading the provider never swaps the
// context object out from under components that already use it.
import { createContext } from 'react'

/** Where a question came from, for analytics: the nav, a note on the overview, or ORORA's read. */
export type AskSource = 'nav' | 'insight' | 'read'

export type AskOroraContextValue = {
  /** AI is in use: the ask-orora flag is on and so is the customer's AI mode. When it's off, nothing offers the chat. */
  enabled: boolean
  /** The account may have ORORA's AI (the flag), even if the customer has turned it off. */
  available: boolean
  /** Go to the Ask page; with a question, ask it straight away. */
  ask: (question?: string, from?: AskSource) => void
  /** Start downloading the chat before it's opened (on hover or focus of a way in). */
  preload: () => void
  /** Start the conversation without a question (the Ask page, opened directly). */
  start: () => void
  /** Where on screen the conversation shows: the Ask page's element, or null when it's elsewhere. */
  setSlot: (element: HTMLElement | null) => void
}

export const AskOroraContext = createContext<AskOroraContextValue | null>(null)
