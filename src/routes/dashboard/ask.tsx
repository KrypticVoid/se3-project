import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useAskOrora } from '~/components/ai/AskOrora'
import Illustration from '~/components/ui/Illustration'
import { useFlagsReady } from '~/hooks/useFlags'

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
  const ready = useFlagsReady()

  useEffect(() => {
    if (enabled) start()
  }, [enabled, start])

  if (!enabled) {
    // Until the flags arrive, nothing: not a flash of "switched off".
    if (!ready) return null
    return (
      <div className="mx-auto my-auto flex max-w-md flex-col items-center px-6 py-10 text-center">
        <Illustration name="compass" className="w-28" />
        <h2 className="mt-3 font-display text-xl text-ink">Ask ORORA isn’t on for your account</h2>
        <p className="mt-1 text-sm text-foreground-secondary">Your overview still has the notes worth knowing about this period.</p>
        <Link to="/dashboard" className="btn btn-secondary mt-5 px-5">
          Back to the overview
        </Link>
      </div>
    )
  }
  return <div ref={setSlot} className="flex min-h-0 flex-1 flex-col" />
}
