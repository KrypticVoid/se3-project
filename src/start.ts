import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'

// Global server behaviour: security headers on every response, server functions
// and API changes answered only for this site's own pages (CSRF), a size cap on
// server-function requests, server-function errors logged on the server but
// never shown to the browser in raw form, and (on Render) keeping the free
// instance awake.

/** Largest server-function request: a full vault (25 sealed months + settings) is well under this. */
const MAX_BODY_BYTES = 8 * 1024 * 1024

/** connect-src also allows PostHog's ingestion address when analytics is on (src/server/analytics.server.ts). */
function contentSecurityPolicy(nonce: string, analyticsOrigin: string | null) {
  return [
    "default-src 'self'",
    // Only our own files, plus inline scripts that carry this response's nonce (theme + hydration).
    `script-src 'self' 'nonce-${nonce}'`,
    // React sets style attributes (bar widths, positions).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // Analytics goes to PostHog's address only, and only after a visitor allows it; its
    // scripts are bundled here, never loaded from PostHog.
    `connect-src 'self'${analyticsOrigin ? ` ${analyticsOrigin}` : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/** Whether the keep-awake visits have been started (src/server/keep-awake.server.ts). */
let awake = false

/** PostHog's address while analytics is on, read once from the environment. */
let analyticsOrigin: Promise<string | null> | null = null

const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ request, next, handlerType }) => {
  // The first request after start-up (Render's health check, right after a deploy) starts them.
  if (!awake) {
    awake = true
    void import('./server/keep-awake.server')
      .then((m) => m.keepAwake())
      .catch((error: unknown) => console.warn('[keep-awake] couldn’t start:', error))
  }

  if (handlerType === 'serverFn' && request.method === 'POST') {
    const length = request.headers.get('content-length')
    if (length === null) return Response.json({ error: 'Length required' }, { status: 411 })
    if (Number(length) > MAX_BODY_BYTES) return Response.json({ error: 'Request too large' }, { status: 413 })
  }

  const nonce = crypto.randomUUID().replaceAll('-', '')
  const result = await next({ context: { nonce } })
  // Copy into a fresh Response (some upstream headers are immutable). Status is passed
  // explicitly: the server runtime's own Response class doesn't round-trip as an init object.
  const original = result.response
  const response = new Response(original.body, {
    status: original.status,
    statusText: original.statusText,
    headers: new Headers(original.headers),
  })
  const headers = response.headers
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  // Vite's dev server injects its own inline scripts, so the CSP applies to production builds.
  if (!import.meta.env.DEV && handlerType === 'router') {
    analyticsOrigin ??= import('./server/analytics.server').then((m) => m.analyticsSetup()?.host ?? null).catch(() => null)
    headers.set('Content-Security-Policy', contentSecurityPolicy(nonce, await analyticsOrigin))
  }
  return { ...result, response }
})

/** Requests that change something: any server function, and any /api/ call other than a read. */
function changesState(handlerType: string, request: Request) {
  if (handlerType === 'serverFn') return true
  return new URL(request.url).pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
}

/**
 * Server functions and the API only answer this site's own pages: the browser's
 * Sec-Fetch-Site must say same-origin (or, from browsers that don't send it, the
 * Origin or Referer must be this site). Anything else gets 403. This backs up the
 * session cookie's SameSite=Strict. Defining a start instance switches off
 * Start's built-in copy of this check (which covers server functions only).
 */
const sameOriginServerFns = createCsrfMiddleware({
  filter: (ctx) => changesState(ctx.handlerType, ctx.request),
  // Behind an HTTPS proxy (as on Render) this server sees its own URL as http://, so
  // an https:// Origin would never match it. Accept this host over https too when
  // the proxy says so. Pages on other sites can't set these headers without a CORS
  // preflight, which this server never grants, so they still can't pass.
  origin: (origin, { request }) => {
    const own = new URL(request.url)
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    return origin === own.origin || (proto === 'https' && origin === `https://${own.host}`)
  },
})

/** Thrown to the browser instead of internal details. */
export class PublicError extends Error {}

const serverFnErrors = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  try {
    return await next()
  } catch (error) {
    // Redirects and not-founds are control flow, not failures.
    if (error instanceof Response || (error as { isNotFound?: boolean } | null)?.isNotFound) throw error
    if (error instanceof PublicError) throw error
    const validation = (error as { name?: string } | null)?.name === 'ZodError' || Array.isArray((error as { issues?: unknown })?.issues)
    console.error('[server-fn]', error)
    throw new PublicError(
      validation ? 'That request wasn’t valid. Please refresh and try again.' : 'Something went wrong on our side. Please try again.',
    )
  }
})

export const startInstance = createStart(() => ({
  // The CSRF check runs inside securityHeaders, so a refusal still carries the headers.
  requestMiddleware: [securityHeaders, sameOriginServerFns],
  functionMiddleware: [serverFnErrors],
}))
