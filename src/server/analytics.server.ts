import '@tanstack/react-start/server-only'
import * as messages from '~/paraglide/messages.js'
import { clientIp, limiter, RULES } from './rate-limit.server'

// POSTHOG_KEY is PostHog's public project key (phc_…), meant to be seen by browsers.

export type AnalyticsSetup = { token: string; host: string }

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
export async function handleAnalytics(request: Request): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  const wait = await limiter.take(`analytics|${clientIp(request)}`, RULES.addressRequests)
  if (wait) {
    headers.set('Retry-After', String(wait))
    return Response.json({ error: { code: 'rate_limited', message: messages.error_rate_limited_requests() } }, { status: 429, headers })
  }
  return Response.json({ analytics: analyticsSetup() }, { headers })
}
