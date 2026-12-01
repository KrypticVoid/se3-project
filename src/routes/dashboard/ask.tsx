import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, type ReactNode } from 'react'
import { useAskOrora } from '~/components/ai/AskOrora'
import { useAiMode } from '~/components/ai/useAiMode'
import Illustration from '~/components/ui/Illustration'

export const Route = createFileRoute('/dashboard/ask')({
  head: () => ({ meta: [{ title: 'Ask ORORA · ORORA' }] }),
  component: AskPage,
})

/**
 * Ask ORORA, as a page of its own. The conversation itself belongs to the app
 * (src/components/ai/AskOrora.tsx), so it carries on while the customer looks
 * at other pages; this page gives it its place on screen.
 */
function AskPage() {
  const { enabled, start, setSlot } = useAskOrora()
  const { ready, available, setOn } = useAiMode()

  useEffect(() => {
    if (enabled) start()
  }, [enabled, start])

  if (enabled) return <div ref={setSlot} className="flex min-h-0 flex-1 flex-col" />
  // Until the flags arrive, nothing: not a flash of "switched off".
  if (!ready) return null
  if (available) {
    // The customer turned AI mode off. Stay here, so turning it back on carries straight on.
    return (
      <Notice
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
  return <Notice title="Ask ORORA isn’t on for your account" body="Your overview still has the notes worth knowing about this period." />
}

function Notice({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="mx-auto my-auto flex max-w-md flex-col items-center px-6 py-10 text-center">
      <Illustration name="compass" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-normal text-ink">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {action}
        <Link to="/dashboard" search={(prev) => ({ period: prev.period })} className={`btn px-5 ${action ? 'btn-ghost' : 'btn-secondary'}`}>
          Back to the overview
        </Link>
      </div>
    </div>
  )
}
