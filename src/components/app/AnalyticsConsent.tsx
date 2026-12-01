import { useLocation, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useAnalyticsState } from '~/hooks/useAnalyticsState'
import { chooseAnalytics, startAnalytics, trackPageview } from '~/lib/analytics'

const PROMISE = 'Never your transactions, amounts, balances or searches.'

/** Starts analytics and asks once whether ORORA may count feature use; nothing is sent until they answer. */
export function AnalyticsConsent() {
  const router = useRouter()
  const { pathname } = useLocation()
  const { available, consent } = useAnalyticsState()

  useEffect(() => {
    startAnalytics()
    // A page view when the path changes, not when a search or filter does.
    return router.subscribe('onResolved', (event) => {
      if (event.pathChanged) trackPageview()
    })
  }, [router])

  if (!available || consent !== null) return null
  // The welcome is one decision at a time: ask once they're in the app.
  if (pathname.startsWith('/dashboard/welcome')) return null
  return (
    // Phones: a card above the bottom bar; large screens: one slim row over the footer.
    <section
      aria-labelledby="analytics-consent-title"
      className="card fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md p-4 sm:p-5 lg:inset-x-0 lg:bottom-4 lg:flex lg:max-w-4xl lg:items-center lg:gap-6 lg:px-5 lg:py-3"
    >
      <div className="min-w-0 lg:flex-1">
        <h2 id="analytics-consent-title" className="font-semibold text-ink lg:text-sm">
          Help us improve ORORA?
        </h2>
        <p className="mt-1 text-sm text-foreground-secondary lg:mt-0">
          With your OK, we count which features get used, like adding a budget, with PostHog. {PROMISE} You can change your mind
          in Profile.
        </p>
      </div>
      <div className="mt-4 flex shrink-0 justify-end gap-2 lg:mt-0">
        <button type="button" className="btn btn-secondary px-4 text-sm" onClick={() => chooseAnalytics('declined')}>
          No thanks
        </button>
        <button type="button" className="btn btn-secondary px-4 text-sm" onClick={() => chooseAnalytics('allowed')}>
          Allow
        </button>
      </div>
    </section>
  )
}
