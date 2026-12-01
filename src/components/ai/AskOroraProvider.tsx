import { useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAiMode } from '~/hooks/useAiMode'
import { track } from '~/lib/analytics'
import type { Period } from '~/lib/spending/schema'
import { AskOroraContext, type AskSource } from './ask-context'
import { AskOpening } from './AskOpening'

// Never rendered on the server (it starts when someone asks), so the server bundle leaves the chat
// client out: import.meta.env.SSR is a constant in each build.
const loadConversation = () =>
  import.meta.env.SSR ? Promise.reject(new Error('Ask ORORA renders in the browser only')) : import('./conversation/Conversation')
const Conversation = lazy(() => loadConversation().then((module) => ({ default: module.Conversation })))

/** Owns Ask ORORA above the pages, so an answer keeps streaming elsewhere; the Ask page lends it a place. */
export function AskOroraProvider({ children }: { children: ReactNode }) {
  const { available, on: enabled } = useAiMode()
  const navigate = useNavigate()
  const [started, setStarted] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [question, setQuestion] = useState<{ text: string; nonce: number } | null>(null)

  // Unmounting the conversation stops its stream, so turning AI back on starts a fresh chat.
  useEffect(() => {
    if (enabled) return
    setStarted(false)
    setQuestion(null)
  }, [enabled])

  const start = useCallback(() => setStarted(true), [])
  const ask = useCallback(
    (text?: string, from: AskSource = 'nav') => {
      track('ask_orora_opened', { from })
      setStarted(true)
      if (text) setQuestion({ text, nonce: Date.now() })
      void navigate({ to: '/dashboard/ask', search: (prev: { period?: Period }) => ({ period: prev.period }) })
    },
    [navigate],
  )
  const preload = useCallback(() => void loadConversation(), [])
  const taken = useCallback(() => setQuestion(null), [])
  const value = useMemo(() => ({ enabled, available, ask, preload, start, setSlot }), [enabled, available, ask, preload, start])

  return (
    <AskOroraContext.Provider value={value}>
      {children}
      {enabled && started && (
        <Suspense fallback={slot ? createPortal(<AskOpening />, slot) : null}>
          <Conversation slot={slot} question={question} onQuestionTaken={taken} />
        </Suspense>
      )}
    </AskOroraContext.Provider>
  )
}
