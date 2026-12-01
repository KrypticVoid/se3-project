import '@tanstack/react-start/server-only'
import { OpenFeature, TypedInMemoryProvider, type EvaluationContext } from '@openfeature/server-sdk'
import { PostHogServerProvider } from '@posthog/openfeature-node-provider'
import { PostHog } from 'posthog-node'
import { DEFAULT_FLAGS, FLAG_KEYS, FLAGS, isFlagKey, type FlagKey, type Flags } from '~/lib/flags'
import type { User } from '~/lib/auth'
import { store } from './auth-api.server'
import { currentSession } from './auth.server'
import { clientIp, limiter, RULES } from './rate-limit.server'

// PostHog's rules are downloaded and decided here (local evaluation), so an account's id and email
// never go to PostHog. Without PostHog, ORORA_FLAGS (ask-orora=on) sets flags for everyone.

const OPENFEATURE_DOMAIN = 'orora'
/** With PostHog's ETags, about 45 000 of the free million requests a month. */
const POLL_MS = 60_000

/** "ask-orora=on, other=off". Anything it doesn't understand is skipped, with a warning. */
export function parseFlagRules(text = ''): Partial<Record<FlagKey, boolean>> {
  const rules: Partial<Record<FlagKey, boolean>> = {}
  for (const part of text.split(',')) {
    if (!part.trim()) continue
    const [key = '', value = ''] = part.split('=').map((s) => s.trim().toLowerCase())
    const on = value === 'on' || value === 'true' ? true : value === 'off' || value === 'false' ? false : null
    if (!isFlagKey(key) || on === null) {
      console.warn(`[flags] ignoring "${part.trim()}" in ORORA_FLAGS: flags are ${FLAG_KEYS.join(', ')}; each is on or off.`)
      continue
    }
    rules[key] = on
  }
  return rules
}

type Setup =
  | { source: 'posthog'; ready: Promise<void>; posthog: PostHog }
  | { source: 'environment'; ready: Promise<void>; rules: Partial<Record<FlagKey, boolean>> }

let setup: Setup | null = null

/** Starts deciding flags from `env`; resolves once the first answers can be given. */
export function configureFlags(env: Record<string, string | undefined> = process.env): Promise<void> {
  return startFlags(env).ready
}

/** The current setup, started with process.env if nothing has started it yet. */
const currentSetup = () => setup ?? startFlags(process.env)

function startFlags(env: Record<string, string | undefined>): Setup {
  void closeFlags()
  const key = env.POSTHOG_KEY?.trim()
  const secretKey = env.POSTHOG_SECRET_KEY?.trim()
  if (key && secretKey) {
    const posthog = new PostHog(key, {
      host: env.POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
      secretKey,
      featureFlagsPollingInterval: POLL_MS,
      // Decide here or not at all: never send an account to PostHog to decide for it.
      strictLocalEvaluation: true,
    })
    posthog.on('error', (error: unknown) => console.error('[flags] PostHog:', error instanceof Error ? error.message : error))
    const provider = new PostHogServerProvider(posthog, { sendFeatureFlagEvents: false })
    setup = { source: 'posthog', posthog, ready: OpenFeature.setProviderAndWait(OPENFEATURE_DOMAIN, provider) }
    if (env.ORORA_FLAGS) console.warn('[flags] PostHog decides the flags; ORORA_FLAGS is ignored.')
    return setup
  }
  if (key || secretKey) console.warn('[flags] PostHog needs both POSTHOG_KEY and POSTHOG_SECRET_KEY; using ORORA_FLAGS until both are set.')
  const rules = parseFlagRules(env.ORORA_FLAGS)
  const flags = Object.fromEntries(
    FLAG_KEYS.map((flag) => {
      const on = rules[flag] ?? FLAGS[flag].default
      return [flag, { variants: { on: true, off: false }, defaultVariant: on ? 'on' : 'off', disabled: false }] as const
    }),
  )
  setup = { source: 'environment', rules, ready: OpenFeature.setProviderAndWait(OPENFEATURE_DOMAIN, new TypedInMemoryProvider(flags)) }
  return setup
}

/** Stops fetching PostHog's rules; for tests, or before configuring again. */
export async function closeFlags() {
  const previous = setup
  setup = null
  if (previous?.source === 'posthog') await previous.posthog.shutdown()
}

type Who = Pick<User, 'id' | 'email' | 'demo'> | null

/** Signed out, every flag is at its default. */
export async function evaluateFlags(user: Who): Promise<Flags> {
  if (!user) return DEFAULT_FLAGS
  await currentSetup().ready
  const client = OpenFeature.getClient(OPENFEATURE_DOMAIN)
  // Person properties PostHog's rules can match, here on the server (they're never sent).
  const context: EvaluationContext = { targetingKey: user.id, email: user.email, demo: user.demo === true }
  const answers = await Promise.all(FLAG_KEYS.map(async (key) => [key, await client.getBooleanValue(key, FLAGS[key].default, context)] as const))
  return { ...DEFAULT_FLAGS, ...Object.fromEntries(answers) }
}

export async function flagOn(key: FlagKey, user: Who): Promise<boolean> {
  return (await evaluateFlags(user))[key]
}

/** For the health check. `ready: false` means bad keys or host, so every flag is at its default. */
export function flagStatus(): { source: 'posthog'; ready: boolean } | { source: 'environment'; flags: Record<FlagKey, string> } {
  const current = currentSetup()
  if (current.source === 'posthog') return { source: 'posthog', ready: current.posthog.isLocalEvaluationReady() }
  const describe = (key: FlagKey) => {
    const on = current.rules[key]
    return on === undefined ? `default (${FLAGS[key].default ? 'on' : 'off'})` : on ? 'on' : 'off'
  }
  return { source: 'environment', flags: Object.fromEntries(FLAG_KEYS.map((key) => [key, describe(key)])) as Record<FlagKey, string> }
}

/** GET /api/flags: this account's answers (signed out: the defaults). */
export async function handleFlags(request: Request): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  const wait = await limiter.take(`flags|${clientIp(request)}`, RULES.addressRequests)
  if (wait) {
    headers.set('Retry-After', String(wait))
    return Response.json({ error: { code: 'rate_limited', message: 'Too many requests. Please try again shortly.' } }, { status: 429, headers })
  }
  try {
    const active = await currentSession(await store(), request)
    return Response.json({ flags: await evaluateFlags(active?.user ?? null) }, { headers })
  } catch (error) {
    console.error('[flags]', error)
    return Response.json({ error: { code: 'server_error', message: 'Something went wrong on our side.' } }, { status: 500, headers })
  }
}
