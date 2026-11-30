import { useEffect, useSyncExternalStore } from 'react'
import { useRouter } from '@tanstack/react-router'
import { analyticsStore, chooseAnalytics, startAnalytics, trackPageview } from '~/lib/analytics'

const useAnalyticsState = () => useSyncExternalStore(analyticsStore.subscribe, analyticsStore.getSnapshot, analyticsStore.getServerSnapshot)

const PROMISE = 'Never your transactions, amounts, balances or searches.'

/**
 * Starts analytics on every page (src/lib/analytics.ts) and asks once whether
 * ORORA may count which features get used. Only when analytics is on for this
 * site; until the visitor answers, nothing is sent. Both answers carry the
 * same weight.
 */
export function AnalyticsConsent() {
  const router = useRouter()
  const { available, consent } = useAnalyticsState()

  useEffect(() => {
    startAnalytics()
    // A page view when the path changes, not when a search or filter does.
    return router.subscribe('onResolved', (event) => {
      if (event.pathChanged) trackPageview()
    })
  }, [router])

  if (!available || consent !== null) return null
  return (
    // A card above the bottom bar on phones; one slim row over the footer on large screens.
    <section
      aria-labelledby="analytics-consent-title"
      className="card fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md p-4 sm:p-5 lg:inset-x-0 lg:bottom-4 lg:flex lg:max-w-4xl lg:items-center lg:gap-6 lg:px-5 lg:py-3"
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

/** The same choice in Profile → Your data. Hidden when analytics is off for this site. */
export function AnalyticsPreference() {
  const { available, consent } = useAnalyticsState()
  if (!available) return null
  return (
    <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm">
      <input
        type="checkbox"
        checked={consent === 'allowed'}
        onChange={(e) => chooseAnalytics(e.target.checked ? 'allowed' : 'declined')}
        className="mt-0.5 size-4 accent-[var(--color-accent)]"
      />
      <span>
        <span className="font-semibold text-ink">Usage analytics</span>
        <span className="block text-foreground-secondary">Count which features you use, with PostHog. {PROMISE}</span>
      </span>
    </label>
  )
}
