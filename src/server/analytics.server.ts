import '@tanstack/react-start/server-only'
import { clientIp, limiter, RULES } from './rate-limit.server'

/*
 * Product analytics with PostHog (src/lib/analytics.ts): only for visitors who
 * say yes, and only named events (which features get used), never what's in
 * them. The browser asks /api/analytics where to send them, so the same
 * POSTHOG_KEY and POSTHOG_HOST as the feature flags (src/server/flags.server.ts)
 * switch it on, at run time, with nothing baked into the build. The project
 * key is PostHog's public one (phc_…), meant to be seen by browsers.
 *
 * ORORA_ANALYTICS=off keeps PostHog for flags but leaves analytics (and its
 * consent banner) out.
 */

export type AnalyticsSetup = { token: string; host: string }

/** Where the browser sends events, or null when analytics is off. */
export function analyticsSetup(env: Record<string, string | undefined> = process.env): AnalyticsSetup | null {
  if (/^(off|false|0)$/i.test(env.ORORA_ANALYTICS?.trim() ?? '')) return null
  const token = env.POSTHOG_KEY?.trim()
  if (!token) return null
  try {
    const url = new URL(env.POSTHOG_HOST?.trim() || 'https://us.i.posthog.com')
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return { token, host: url.origin }
  } catch {
    return null
  }
}

/** GET /api/analytics: { analytics: { token, host } } or { analytics: null }. */
export function handleAnalytics(request: Request): Response {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  const wait = limiter.take(`analytics|${clientIp(request)}`, RULES.addressRequests)
  if (wait) {
    headers.set('Retry-After', String(wait))
    return Response.json({ error: { code: 'rate_limited', message: 'Too many requests. Please try again shortly.' } }, { status: 429, headers })
  }
  return Response.json({ analytics: analyticsSetup() }, { headers })
}
