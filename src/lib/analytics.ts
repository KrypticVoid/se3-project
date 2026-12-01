import { z } from 'zod'
import type { PostHog } from 'posthog-js/dist/module.slim.no-external'
import { apiRequest } from './api'
import { authStore } from './auth-client'
import { scrubEvent, type AnalyticsEvent, type AnalyticsEvents } from './analytics-privacy'

// PostHog loads only after a yes: until then nothing is downloaded, stored or sent. Every
// optional collector is off in code, so PostHog's dashboard can't switch one on.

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

/** An account id, 'demo', nobody (null), or not yet checked (undefined). */
let identified: string | null | undefined

/** The account id only, never the name or email; the shared demo account stays anonymous. */
function followAccount(posthog: PostHog) {
  if (!allowed()) return
  const auth = authStore.getSnapshot()
  if (auth.status === 'unknown') return
  const user = auth.status === 'authenticated' ? auth.user : null
  const who = user ? (user.demo ? 'demo' : user.id) : null
  if (who === identified) return
  // PostHog remembers who it was told about across visits. When that isn't this account, start
  // a fresh anonymous visitor, so nobody's activity is joined to someone else's.
  const known = posthog.get_property('$user_state') === 'identified' ? posthog.get_distinct_id() : null
  if ((known !== null && known !== who) || (posthog.get_property('demo') === true && who !== 'demo')) posthog.reset()
  if (who === 'demo') posthog.register({ demo: true })
  else if (who !== null) posthog.identify(who)
  identified = who
}

function load(): Promise<PostHog | null> {
  // Constant in each build, so the server bundle leaves PostHog's browser library out altogether.
  if (import.meta.env.SSR || !setup) return Promise.resolve(null)
  const { token, host } = setup
  client ??= import('posthog-js/dist/module.slim.no-external')
    .then(({ default: posthog }) => {
      posthog.init(token, {
        api_host: host,
        // The slim build has no extensions, and nothing is ever loaded from PostHog.
        disable_external_dependency_loading: true,
        // The server decides flags; skipping remote config stops PostHog's dashboard overriding this.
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

export function track<E extends AnalyticsEvent>(event: E, ...[properties]: AnalyticsEvents[E] extends undefined ? [] : [AnalyticsEvents[E]]) {
  if (!allowed()) return
  void client?.then((posthog) => posthog?.capture(event, properties))
}

/** So a page load and the router's first navigation count once. */
let lastPath: string | null = null

function pageview(posthog: PostHog) {
  if (location.pathname === lastPath) return
  lastPath = location.pathname
  posthog.capture('$pageview')
}

/** Only when the path changes, never for search or filter changes. */
export function trackPageview() {
  if (!allowed()) return
  void client?.then((posthog) => posthog && pageview(posthog))
}
