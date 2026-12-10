import { useEffect } from 'react'
import { useAiMode } from '~/hooks/useAiMode'
import { useAskOrora } from '~/hooks/useAskOrora'
import * as messages from '~/paraglide/messages.js'
import { AskNotice } from './AskNotice'

/** Lends the app's conversation a place on screen. */
export function AskPage() {
  const { enabled, start, setSlot } = useAskOrora()
  const { ready, available, setOn } = useAiMode()

  useEffect(() => {
    if (enabled) start()
  }, [enabled, start])

  if (enabled) return <div ref={setSlot} className="flex min-h-0 flex-1 flex-col" />
  // Nothing until the flags arrive, rather than a flash of "switched off".
  if (!ready) return null
  if (available) {
    // Stays here, so turning AI back on carries straight on.
    return (
      <AskNotice
        title={messages.ai_ask_page_off_title()}
        body={messages.ai_ask_page_off_body()}
        action={
          <button type="button" onClick={() => setOn(true, 'ask')} className="btn btn-primary px-5">
            {messages.ai_ask_page_off_turn_on()}
          </button>
        }
      />
    )
  }
  return <AskNotice title={messages.ai_ask_page_unavailable_title()} body={messages.ai_ask_page_unavailable_body()} />
}
