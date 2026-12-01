import '@tanstack/react-start/server-only'
import type { AnyTextAdapter } from '@tanstack/ai'
import type { SignOutReason } from '~/lib/auth'
import { store } from './auth-api.server'
import { currentSession, tokenHashOf } from './auth.server'
import { flagOn } from './flags.server'
import { clientIp, limiter, RULES, type Rule } from './rate-limit.server'
import { endedReason } from './session-events.server'

/*
 * What every AI request shares: Ask ORORA's chat (./chat.server.ts), ORORA's
 * read and statement sorting (./ai-tasks.server.ts).
 *
 * Every request costs money on the operator's Anthropic key, so it needs a
 * signed-in session whose account has the ask-orora flag on, and stays inside
 * daily limits per account, per address and for the whole server
 * (ORORA_AI_DAILY_LIMIT). The customer's data never comes here in bulk, and
 * nothing is kept or logged.
 */

type User = NonNullable<Awaited<ReturnType<typeof currentSession>>>['user']

export const DEFAULT_MODEL = 'claude-opus-5-5'
/** Models that can hand a declined request to another model (Anthropic's server-side fallbacks). */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-opus-5', 'claude-fable-5', 'claude-fable-5-1', 'claude-fable-5-2'])

export const apiKey = () => process.env.ANTHROPIC_API_KEY?.trim() || null
/** Development only: a scripted stand-in for Claude (./chat-fake.server.ts). */
export const scripted = () => process.env.ORORA_AI_FAKE === 'true' && process.env.NODE_ENV !== 'production'

export function modelName() {
  return process.env.ORORA_AI_MODEL?.trim() || DEFAULT_MODEL
}

/** For the health check and the app: is a model configured (never the key itself)? */
export function aiStatus() {
  if (scripted()) return { available: true, model: 'scripted' }
  return { available: apiKey() !== null, model: apiKey() ? modelName() : null }
}

/** Claude through the operator's key, or the scripted stand-in in development. */
export async function claude(): Promise<AnyTextAdapter> {
  if (scripted()) return (await import('./chat-fake.server')).scriptedModel()
  const { ANTHROPIC_MODELS, createAnthropicChat } = await import('@tanstack/ai-anthropic')
  const wanted = modelName()
  const model = (ANTHROPIC_MODELS as readonly string[]).includes(wanted) ? (wanted as (typeof ANTHROPIC_MODELS)[number]) : DEFAULT_MODEL
  if (model !== wanted) console.warn(`[ai] ORORA_AI_MODEL "${wanted}" isn't a known Claude model; using ${DEFAULT_MODEL}.`)
  return createAnthropicChat(model, apiKey()!) as AnyTextAdapter
}

/** Room for the answer (and the thinking before it), and a fallback model where Anthropic offers one. */
export function modelOptions(model: string, maxTokens: number) {
  return { max_tokens: maxTokens, ...(FALLBACK_MODELS.has(model) ? { fallbacks: 'default' as const } : {}) }
}

/** South African date, so "this month" means the customer's month. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(now)

/** The whole server's daily allowance, so a busy day can't run up an unbounded bill. */
function serverRule(): Rule {
  const limit = Number(process.env.ORORA_AI_DAILY_LIMIT)
  return { limit: Number.isInteger(limit) && limit > 0 ? limit : 600, windowMs: 24 * 60 * 60_000 }
}

export type Refusal = {
  status: number
  code: string
  message: string
  retryAfter?: number
  /** On a 401: why the session ended, when this server knows (src/server/session-events.server.ts). */
  reason?: SignOutReason
}

const OFF: Refusal = { status: 503, code: 'ai_unavailable', message: 'ORORA’s AI isn’t switched on for this server.' }

/**
 * The checks before a request may reach the model: a model is configured, the
 * customer is signed in, the ask-orora flag is on for them, and the body isn't
 * too big. Returns the signed-in user and the body, or why not.
 */
export async function admit(
  request: Request,
  { maxBodyBytes, hasAdapter = false }: { maxBodyBytes: number; hasAdapter?: boolean },
): Promise<{ user: User; text: string } | Refusal> {
  if (!hasAdapter && !apiKey() && !scripted()) return OFF
  const active = await currentSession(await store(), request)
  if (!active) {
    const reason = endedReason(tokenHashOf(request))
    return { status: 401, code: 'unauthorized', message: 'Sign in to use ORORA’s AI.', ...(reason && { reason }) }
  }
  if (!(await flagOn('ask-orora', active.user))) {
    return { status: 403, code: 'feature_off', message: 'ORORA’s AI isn’t switched on for this account.' }
  }
  const declared = Number(request.headers.get('content-length') ?? 0)
  const tooLong: Refusal = { status: 413, code: 'too_long', message: 'That’s more than ORORA’s AI can take at once.' }
  if (declared > maxBodyBytes) return tooLong
  const text = await request.text()
  if (Buffer.byteLength(text) > maxBodyBytes) return tooLong
  return { user: active.user, text }
}

export const refused = (result: unknown): result is Refusal => typeof result === 'object' && result !== null && 'status' in result && 'code' in result

/** Count one request to the model against the daily limits; a refusal when one is used up. */
export function charge(request: Request, user: User): Refusal | null {
  const wait =
    limiter.take(`chat|address|${clientIp(request)}`, RULES.chatAddress) ??
    (user.demo ? null : limiter.take(`chat|account|${user.id}`, RULES.chatAccount)) ??
    limiter.take('chat|server', serverRule())
  return wait === null ? null : { status: 429, code: 'rate_limited', message: 'ORORA’s AI has answered a lot today. Try again later.', retryAfter: wait }
}

/** A JSON response that's never cached. */
export function json(body: unknown, status: number, retryAfter?: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter))
  return Response.json(body, { status, headers })
}
