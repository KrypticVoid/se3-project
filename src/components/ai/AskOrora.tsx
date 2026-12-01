import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '~/components/ui/Icon'
import { track } from '~/lib/analytics'
import type { Period } from '~/lib/spending/schema'
import { AskOroraContext, type AskSource } from './ask-context'
import { useAiMode } from './useAiMode'

const loadConversation = () => import('./Conversation')
const Conversation = lazy(loadConversation)

/**
 * Owns Ask ORORA for the signed-in app. The conversation lives here, above
 * the pages, so it keeps going (an answer still streaming, a tool still
 * running) while the customer looks at other pages; the Ask page only lends
 * it a place on screen. The chat code downloads the first time it's wanted.
 * It lives only in this page's memory: reloading or signing out ends it.
 * Behind the ask-orora feature flag (when it's off, nothing offers it, and
 * the server refuses it anyway) and the customer's AI mode switch: turning
 * that off ends the conversation, stopping any answer still on its way.
 */
export function AskOroraProvider({ children }: { children: ReactNode }) {
  const { available, on: enabled } = useAiMode()
  const navigate = useNavigate()
  const { period } = useSearch({ strict: false }) as { period?: string }
  const [started, setStarted] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [question, setQuestion] = useState<{ text: string; nonce: number } | null>(null)

  // AI turned off: unmount the conversation (which stops its stream) and drop
  // any question still queued, so turning it back on starts a fresh chat.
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
      void navigate({ to: '/dashboard/ask', search: period ? { period } : {} } as never)
    },
    [navigate, period],
  )
  const preload = useCallback(() => void loadConversation(), [])
  const taken = useCallback(() => setQuestion(null), [])
  const value = useMemo(() => ({ enabled, available, ask, preload, start, setSlot }), [enabled, available, ask, preload, start])

  return (
    <AskOroraContext.Provider value={value}>
      {children}
      {enabled && started && (
        <Suspense fallback={slot ? createPortal(<Opening />, slot) : null}>
          <Conversation slot={slot} question={question} onQuestionTaken={taken} />
        </Suspense>
      )}
    </AskOroraContext.Provider>
  )
}

function Opening() {
  return <p className="m-auto py-10 text-sm text-foreground-muted">Opening Ask ORORA…</p>
}

export function useAskOrora() {
  const context = useContext(AskOroraContext)
  if (!context) throw new Error('useAskOrora must be used inside <AskOroraProvider>')
  return context
}

/** Ask ORORA in the main navigation, after the pages (a list item of its own): a quiet sparkle, current when the Ask page is open. */
export function AskNavLink() {
  const { enabled, preload } = useAskOrora()
  if (!enabled) return null
  return (
    <li>
      <Link
        to="/dashboard/ask"
        search={(prev: { period?: Period }) => ({ period: prev.period })}
        onClick={() => track('ask_orora_opened', { from: 'nav' })}
        onPointerEnter={preload}
        onFocus={preload}
        className="nav-mark gap-1.5"
      >
        <Icon name="sparkle" className="size-4 text-accent-text" />
        Ask
        <span className="sr-only"> ORORA about your money</span>
      </Link>
    </li>
  )
}

/** The same way in for phones, where the page links live in the bottom bar: an icon in the masthead. */
export function AskIconLink() {
  const { enabled, preload } = useAskOrora()
  if (!enabled) return null
  return (
    <Link
      to="/dashboard/ask"
      search={(prev: { period?: Period }) => ({ period: prev.period })}
      onClick={() => track('ask_orora_opened', { from: 'nav' })}
      onPointerEnter={preload}
      onFocus={preload}
      aria-label="Ask ORORA about your money"
      className="btn btn-ghost size-10 rounded-full p-0 text-accent-text aria-[current=page]:bg-accent-bg lg:hidden"
    >
      <Icon name="sparkle" className="size-5" />
    </Link>
  )
}
