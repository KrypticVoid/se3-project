import '@tanstack/react-start/server-only'
import type { AnyTextAdapter } from '@tanstack/ai'
import type { SignOutReason } from '~/lib/auth'
import { store } from './auth-api.server'
import { currentSession, tokenHashOf } from './auth.server'
import { readBody, saysJson } from './body.server'
import { flagOn } from './flags.server'
import { clientIp, limiter, RULES, type Rule } from './rate-limit.server'
import { endedReason } from './session-events.server'

// Every request costs money on the operator's Anthropic key, so it needs a session with the
// ask-orora flag on and stays inside daily limits. Customer data never comes here in bulk.

type User = NonNullable<Awaited<ReturnType<typeof currentSession>>>['user']

export const DEFAULT_MODEL = 'claude-opus-5-5'
/** Models that can hand a declined request to another model (Anthropic's server-side fallbacks). */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-opus-5', 'claude-fable-5', 'claude-fable-5-1', 'claude-fable-5-2'])

export const anthropicApiKey = () => process.env.ANTHROPIC_API_KEY?.trim() || null
/** Development only: a scripted stand-in for Claude (./chat-fake.server.ts). */
export const isScripted = () => process.env.ORORA_AI_FAKE === 'true' && process.env.NODE_ENV !== 'production'

export function modelName() {
  return process.env.ORORA_AI_MODEL?.trim() || DEFAULT_MODEL
}

/** For the health check and the app: is a model configured (never the key itself)? */
export function aiStatus() {
  if (isScripted()) return { available: true, model: 'scripted' }
  return { available: anthropicApiKey() !== null, model: anthropicApiKey() ? modelName() : null }
}

/** Claude through the operator's key, or the scripted stand-in in development. */
export async function claudeAdapter(): Promise<AnyTextAdapter> {
  if (isScripted()) return (await import('./chat-fake.server')).scriptedModel()
  const { ANTHROPIC_MODELS, createAnthropicChat } = await import('@tanstack/ai-anthropic')
  const wanted = modelName()
  const model = (ANTHROPIC_MODELS as readonly string[]).includes(wanted) ? (wanted as (typeof ANTHROPIC_MODELS)[number]) : DEFAULT_MODEL
  if (model !== wanted) console.warn(`[ai] ORORA_AI_MODEL "${wanted}" isn't a known Claude model; using ${DEFAULT_MODEL}.`)
  const key = anthropicApiKey()
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set')
  return createAnthropicChat(model, key) as AnyTextAdapter
}

/** Room for the answer and the thinking before it, plus a fallback model where Anthropic has one. */
export function modelOptions(model: string, maxTokens: number) {
  return { max_tokens: maxTokens, ...(FALLBACK_MODELS.has(model) ? { fallbacks: 'default' as const } : {}) }
}

/** So "this month" means the customer's month. */
export const todayInSouthAfrica = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(now)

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
  /** On a 401: why the session ended, when this server knows. */
  reason?: SignOutReason
}

const OFF: Refusal = { status: 503, code: 'ai_unavailable', message: 'ORORA’s AI isn’t switched on for this server.' }

/** Model configured, signed in, ask-orora on, body small enough: the user and body, or why not. */
export async function admit(
  request: Request,
  { maxBodyBytes, hasAdapter = false }: { maxBodyBytes: number; hasAdapter?: boolean },
): Promise<{ user: User; text: string } | Refusal> {
  if (!hasAdapter && !anthropicApiKey() && !isScripted()) return OFF
  const active = await currentSession(await store(), request)
  if (!active) {
    const reason = endedReason(tokenHashOf(request))
    return { status: 401, code: 'unauthorized', message: 'Sign in to use ORORA’s AI.', ...(reason && { reason }) }
  }
  if (!(await flagOn('ask-orora', active.user))) {
    return { status: 403, code: 'feature_off', message: 'ORORA’s AI isn’t switched on for this account.' }
  }
  if (!saysJson(request)) return { status: 415, code: 'unsupported_type', message: 'That request wasn’t valid.' }
  const text = await readBody(request, maxBodyBytes)
  if (text === null) return { status: 413, code: 'too_long', message: 'That’s more than ORORA’s AI can take at once.' }
  return { user: active.user, text }
}

export const isRefusal = (result: unknown): result is Refusal => typeof result === 'object' && result !== null && 'status' in result && 'code' in result

/** Count one request to the model against the daily limits; a refusal when one is used up. */
export async function charge(request: Request, user: User): Promise<Refusal | null> {
  // In turn, so a request one limit refuses isn't counted against the next.
  const wait =
    (await limiter.take(`chat|address|${clientIp(request)}`, RULES.chatAddress)) ??
    (user.demo ? null : await limiter.take(`chat|account|${user.id}`, RULES.chatAccount)) ??
    (await limiter.take('chat|server', serverRule()))
  return wait === null ? null : { status: 429, code: 'rate_limited', message: 'ORORA’s AI has answered a lot today. Try again later.', retryAfter: wait }
}

/** A JSON response that's never cached. */
export function json(body: unknown, status: number, retryAfter?: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter))
  return Response.json(body, { status, headers })
}
