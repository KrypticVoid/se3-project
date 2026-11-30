import { z } from 'zod'
import type { PostHog } from 'posthog-js/dist/module.slim.no-external'
import { apiRequest } from './api'
import { authStore } from './auth-client'
import { scrubEvent, type AnalyticsEvent, type AnalyticsEvents } from './analytics-privacy'

/*
 * Product analytics with PostHog, only for visitors who say yes
 * (components/app/AnalyticsConsent.tsx, or Profile). Until then PostHog isn't
 * even downloaded, nothing is stored for it, and nothing is sent.
 *
 * With a yes, ORORA sends the named events in analytics-privacy.ts (which
 * features get used, never what's in them), page views without anything after
 * the path, and the account's id (never its name or email; the shared demo
 * account isn't identified). Everything else PostHog can collect is off in
 * code, so a setting in PostHog's dashboard can't turn it on: autocapture,
 * session recording, heatmaps, surveys, error tracking, feature flags (ORORA's
 * server decides those) and loading scripts from PostHog. Its slim build is
 * bundled with the app and downloaded only after a yes (about 55 kB gzipped);
 * error tracking would need every PostHog extension (about 70 kB more).
 *
 * The answer is kept on this device (localStorage), per browser.
 */

const CONSENT_KEY = 'orora:analytics'

export type Consent = 'allowed' | 'declined'
export type AnalyticsState = { available: boolean; consent: Consent | null }

const setupSchema = z.object({ analytics: z.object({ token: z.string().min(1), host: z.string().url() }).nullable() })

const SERVER_STATE: AnalyticsState = { available: false, consent: null }
let state: AnalyticsState = SERVER_STATE
const listeners = new Set<() => void>()

function update(next: Partial<AnalyticsState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

/** Whether analytics is on for this site, and this visitor's answer (for useSyncExternalStore). */
export const analyticsStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot: () => state,
  getServerSnapshot: () => SERVER_STATE,
}

function readConsent(): Consent | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY)
    return value === 'allowed' || value === 'declined' ? value : null
  } catch {
    return null
  }
}

function writeConsent(consent: Consent) {
  try {
    localStorage.setItem(CONSENT_KEY, consent)
  } catch {
    // Private mode or blocked storage: the answer lasts for this page only.
  }
}

let setup: { token: string; host: string } | null = null
let checked = false
let client: Promise<PostHog | null> | null = null
const allowed = () => state.consent === 'allowed'

/** Once per page load: is analytics on for this site? Starts PostHog if this visitor said yes before. */
export function startAnalytics() {
  if (checked || typeof window === 'undefined') return
  checked = true
  apiRequest('/api/analytics')
    .then((body) => {
      setup = setupSchema.parse(body).analytics
      update({ available: setup !== null, consent: readConsent() })
      if (allowed()) void load()
    })
    .catch(() => {
      // Analytics stays off; the app doesn't need it.
    })
}

/** The visitor's answer, from the banner or Profile. */
export function chooseAnalytics(consent: Consent) {
  writeConsent(consent)
  update({ consent })
  if (consent === 'allowed') {
    void load().then((posthog) => {
      if (posthog?.has_opted_out_capturing()) {
        // Said no earlier in this visit: start again as a new anonymous visitor.
        posthog.reset()
        identified = undefined
        lastPath = null
        posthog.opt_in_capturing()
        followAccount(posthog)
        pageview(posthog)
      }
    })
  } else {
    void client?.then((posthog) => {
      // reset() clears PostHog's own opt-out, so it has to come first.
      posthog?.reset()
      posthog?.opt_out_capturing()
      identified = undefined
    })
  }
}

/** Who PostHog was last told about on this page: an account id, 'demo', nobody (null), or not yet checked. */
let identified: string | null | undefined

/** The account id only (never the name or email); the shared demo account stays anonymous. */
function followAccount(posthog: PostHog) {
  if (!allowed()) return
  const auth = authStore.getSnapshot()
  if (auth.status === 'unknown') return
  const user = auth.status === 'authenticated' ? auth.user : null
  const who = user ? (user.demo ? 'demo' : user.id) : null
  if (who === identified) return
  // PostHog remembers who it was told about, across visits. Whenever that isn't this account
  // (signed out, someone else signed in on this device, or leaving the demo account), start
  // a fresh anonymous visitor, so nobody's activity is joined to someone else's.
  const known = posthog.get_property('$user_state') === 'identified' ? posthog.get_distinct_id() : null
  if ((known !== null && known !== who) || (posthog.get_property('demo') === true && who !== 'demo')) posthog.reset()
  if (who === 'demo') posthog.register({ demo: true })
  else if (who !== null) posthog.identify(who)
  identified = who
}

function load(): Promise<PostHog | null> {
  if (!setup) return Promise.resolve(null)
  const { token, host } = setup
  client ??= import('posthog-js/dist/module.slim.no-external')
    .then(({ default: posthog }) => {
      posthog.init(token, {
        api_host: host,
        // The slim build has no extensions, and nothing is ever loaded from PostHog.
        disable_external_dependency_loading: true,
        // ORORA's server decides feature flags. This also skips PostHog's remote config, so
        // settings in its dashboard can't switch on anything below.
        advanced_disable_flags: true,
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_heatmaps: false,
        enable_heatmaps: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_web_experiments: true,
        mask_all_text: true,
        mask_all_element_attributes: true,
        capture_exceptions: false,
        // No cookies; people are only profiled once they sign in.
        persistence: 'localStorage',
        person_profiles: 'identified_only',
        before_send: (event) => scrubEvent(event),
      })
      if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing()
      followAccount(posthog)
      authStore.subscribe(() => followAccount(posthog))
      pageview(posthog)
      return posthog
    })
    .catch((error: unknown) => {
      console.warn('[analytics] PostHog couldn’t start', error)
      client = null
      return null
    })
  return client
}

/** A named event (analytics-privacy.ts lists them and the only properties they carry). */
export function track<E extends AnalyticsEvent>(event: E, ...[properties]: AnalyticsEvents[E] extends undefined ? [] : [AnalyticsEvents[E]]) {
  if (!allowed()) return
  void client?.then((posthog) => posthog?.capture(event, properties))
}

/** The path of the last page view sent, so a page load and the router's first navigation count once. */
let lastPath: string | null = null

function pageview(posthog: PostHog) {
  if (location.pathname === lastPath) return
  lastPath = location.pathname
  posthog.capture('$pageview')
}

/** A page view, when the path changes (never for search or filter changes). */
export function trackPageview() {
  if (!allowed()) return
  void client?.then((posthog) => posthog && pageview(posthog))
}
