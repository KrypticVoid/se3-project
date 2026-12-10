import { useMatch, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAiMode } from '~/hooks/useAiMode'
import { track } from '~/lib/analytics'
import type { Period } from '~/lib/spending/schema'
import { AskOroraContext, type AskSource } from './ask-context'
import { AskOpening } from './AskOpening'

// Client-only, so the server bundle leaves the chat client out (import.meta.env.SSR is a build constant).
const loadConversation = () =>
  import.meta.env.SSR ? Promise.reject(new Error('Ask ORORA renders in the browser only')) : import('./conversation/Conversation')
const Conversation = lazy(() => loadConversation().then((module) => ({ default: module.Conversation })))

/** Back to whichever opener is showing: the launcher, or the masthead icon on phones. */
function focusOpener() {
  requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('[data-ask-opener]')].find((element) => element.offsetParent !== null)?.focus())
}

/** Owns Ask ORORA above the pages, so an answer keeps streaming elsewhere; the Ask page or the small panel lends it a place. */
export function AskOroraProvider({ children }: { children: ReactNode }) {
  const { available, on: enabled } = useAiMode()
  const navigate = useNavigate()
  const onAskPage = useMatch({ from: '/dashboard/ask', shouldThrow: false }) !== undefined
  const [started, setStarted] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [question, setQuestion] = useState<{ text: string; nonce: number } | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)

  // The Ask page takes the conversation over, so the panel doesn't reopen on the way out.
  if (onAskPage && panelOpen) setPanelOpen(false)

  // Turning AI off unmounts the conversation, stopping its stream, so turning it back on starts a fresh chat.
  if (!enabled && (started || question || panelOpen)) {
    setStarted(false)
    setQuestion(null)
    setPanelOpen(false)
  }

  const start = useCallback(() => setStarted(true), [])
  const ask = useCallback(
    (text?: string, from: AskSource = 'nav') => {
      track('ask_orora_opened', { from })
      setStarted(true)
      if (text) setQuestion({ text, nonce: Date.now() })
      if (!onAskPage) setPanelOpen(true)
    },
    [onAskPage],
  )
  const closePanel = useCallback(() => {
    setPanelOpen(false)
    focusOpener()
  }, [])
  const expand = useCallback(() => {
    void navigate({ to: '/dashboard/ask', search: (previous: { period?: Period }) => ({ period: previous.period }) })
  }, [navigate])
  const preload = useCallback(() => void loadConversation(), [])
  const taken = useCallback(() => setQuestion(null), [])
  const value = useMemo(
    () => ({ enabled, available, ask, panelOpen: enabled && panelOpen, closePanel, expand, onAskPage, preload, start, setSlot }),
    [enabled, available, ask, panelOpen, closePanel, expand, onAskPage, preload, start],
  )

  return (
    <AskOroraContext.Provider value={value}>
      {children}
      {enabled && started && (
        <Suspense fallback={slot ? createPortal(<AskOpening />, slot) : null}>
          <Conversation slot={slot} compact={!onAskPage} question={question} onQuestionTaken={taken} />
        </Suspense>
      )}
    </AskOroraContext.Provider>
  )
}
