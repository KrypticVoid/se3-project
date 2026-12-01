import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start'

// A full vault (25 sealed months + settings) is well under this.
const MAX_BODY_BYTES = 8 * 1024 * 1024

function contentSecurityPolicy(nonce: string, analyticsOrigin: string | null) {
  return [
    "default-src 'self'",
    // Inline scripts (theme, hydration) run only with this response's nonce.
    `script-src 'self' 'nonce-${nonce}'`,
    // React sets style attributes (bar widths, positions).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // PostHog's scripts are bundled, so only its ingestion address is allowed (after consent).
    `connect-src 'self'${analyticsOrigin ? ` ${analyticsOrigin}` : ''}`,
    // Nothing registers a worker (the mock bank answers in the page).
    "worker-src 'none'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

let keepAwakeStarted = false

let analyticsOrigin: Promise<string | null> | null = null

const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ request, next, handlerType }) => {
  // The first request (Render's health check after a deploy) starts the keep-awake visits.
  if (!keepAwakeStarted) {
    keepAwakeStarted = true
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
  // Upstream headers may be immutable, and the runtime's Response doesn't round-trip as an init.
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
  // Vite's dev server injects inline scripts, so the CSP is production-only.
  if (!import.meta.env.DEV && handlerType === 'router') {
    analyticsOrigin ??= import('./server/analytics.server').then((m) => m.analyticsSetup()?.host ?? null).catch(() => null)
    headers.set('Content-Security-Policy', contentSecurityPolicy(nonce, await analyticsOrigin))
  }
  return { ...result, response }
})

function changesState(handlerType: string, request: Request) {
  if (handlerType === 'serverFn') return true
  // Routes match case-insensitively, so /API/… must be caught too.
  return new URL(request.url).pathname.toLowerCase().startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
}

// CSRF: only this site's pages may change state, backing up the cookie's SameSite=Strict.
// Defining a start instance turns off Start's own check, which covers server functions only.
const sameOriginServerFns = createCsrfMiddleware({
  filter: (ctx) => changesState(ctx.handlerType, ctx.request),
  // Render's HTTPS proxy makes this server see itself as http://, so trust x-forwarded-proto.
  // Cross-site pages can't set it without a CORS preflight, which is never granted.
  origin: (origin, { request }) => {
    const own = new URL(request.url)
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    return origin === own.origin || (proto === 'https' && origin === `https://${own.host}`)
  },
})

/** An error whose message is safe to show in the browser. */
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
