// Only the context lives here, so hot-reloading the provider never swaps the
// context object out from under components that already use it.
import { createContext } from 'react'

export type AskOroraContextValue = {
  /** The ask-orora feature flag: when it's off, nothing offers the chat. */
  enabled: boolean
  /** Open the chat; with a question, ask it straight away. */
  ask: (question?: string) => void
  /** Start downloading the chat before it's opened (on hover or focus of a way in). */
  preload: () => void
}

export const AskOroraContext = createContext<AskOroraContextValue | null>(null)
