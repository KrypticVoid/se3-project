import { useEffect } from 'react'
import { useAiMode } from '~/hooks/useAiMode'
import { useAskOrora } from '~/hooks/useAskOrora'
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
        title="AI mode is off"
        body="While it’s off, nothing about your money is sent to Claude. Your overview still has its own notes."
        action={
          <button type="button" onClick={() => setOn(true, 'ask')} className="btn btn-primary px-5">
            Turn on AI mode
          </button>
        }
      />
    )
  }
  return <AskNotice title="Ask ORORA isn’t on for your account" body="Your overview still has the notes worth knowing about this period." />
}
