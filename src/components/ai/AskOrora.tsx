import { lazy, Suspense, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import Dialog from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import { useFlag } from '~/hooks/useFlags'
import { AskOroraContext } from './ask-context'
import { track } from '~/lib/analytics'

const loadPanel = () => import('./ChatPanel')
const ChatPanel = lazy(loadPanel)

/**
 * Owns Ask ORORA for the signed-in app. The chat itself (and the AI client
 * library) downloads the first time it's wanted, and then stays mounted so a
 * conversation survives closing the panel. It lives only in this page's
 * memory: reloading or signing out ends it. Behind the ask-orora feature flag:
 * when it's off, nothing offers the chat (and the server refuses it anyway).
 */
export function AskOroraProvider({ children }: { children: ReactNode }) {
  const enabled = useFlag('ask-orora')
  const [started, setStarted] = useState(false)
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState<{ text: string; nonce: number } | null>(null)

  const ask = useCallback((text?: string) => {
    track('ask_orora_opened', { from: text ? 'insight' : 'masthead' })
    setStarted(true)
    setOpen(true)
    if (text) setQuestion({ text, nonce: Date.now() })
  }, [])
  const preload = useCallback(() => void loadPanel(), [])
  const close = useCallback(() => setOpen(false), [])
  const taken = useCallback(() => setQuestion(null), [])
  const value = useMemo(() => ({ enabled, ask, preload }), [enabled, ask, preload])

  return (
    <AskOroraContext.Provider value={value}>
      {children}
      {enabled && started && (
        <Suspense
          fallback={
            <Dialog open={open} onClose={close} title="Ask ORORA">
              <p className="px-5 py-10 text-center text-sm text-foreground-secondary">Opening…</p>
            </Dialog>
          }
        >
          <ChatPanel open={open} onClose={close} question={question} onQuestionTaken={taken} />
        </Suspense>
      )}
    </AskOroraContext.Provider>
  )
}

export function useAskOrora() {
  const context = useContext(AskOroraContext)
  if (!context) throw new Error('useAskOrora must be used inside <AskOroraProvider>')
  return context
}

/** The way into the chat from the masthead: a quiet pill on large screens, an icon on phones. */
export function AskButton() {
  const { enabled, ask, preload } = useAskOrora()
  if (!enabled) return null
  return (
    <button
      type="button"
      onClick={() => ask()}
      onPointerEnter={preload}
      onFocus={preload}
      className="btn btn-ghost min-h-10 rounded-full px-2.5 text-sm whitespace-nowrap text-accent-text sm:px-3.5"
      aria-label="Ask ORORA about your money"
    >
      <Icon name="sparkle" className="size-5 sm:size-4" />
      <span className="hidden sm:inline">Ask</span>
    </button>
  )
}
