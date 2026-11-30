import '@tanstack/react-start/server-only'
import { OpenFeature, TypedInMemoryProvider, type EvaluationContext } from '@openfeature/server-sdk'
import { PostHogServerProvider } from '@posthog/openfeature-node-provider'
import { PostHog } from 'posthog-node'
import { DEFAULT_FLAGS, FLAG_KEYS, FLAGS, isFlagKey, type FlagKey, type Flags } from '~/lib/flags'
import type { User } from '~/lib/auth'
import { store } from './auth-api.server'
import { currentSession } from './auth.server'
import { clientIp, limiter, RULES } from './rate-limit.server'

/*
 * Feature flags, with OpenFeature (https://openfeature.dev): code asks an
 * OpenFeature client, and a provider decides.
 *
 * The provider is PostHog (https://posthog.com; flags are free up to a million
 * requests a month). Flags are switched on, rolled out to a share of accounts,
 * or aimed at chosen people in PostHog's dashboard, and a change reaches the
 * server within a minute, with no redeploy. It needs:
 *
 *   POSTHOG_KEY         the project API key (phc_…)
 *   POSTHOG_SECRET_KEY  a project secret API key with the "Local feature flag evaluation" preset (phs_…)
 *   POSTHOG_HOST        https://us.i.posthog.com (the default) or https://eu.i.posthog.com
 *
 * The server downloads the flags' rules and decides here ("local evaluation"),
 * so an account's id and email never go to PostHog: strictLocalEvaluation
 * stops it asking PostHog about anyone, and no events are sent. A rule that
 * can only be decided on PostHog's side (experience continuity, static
 * cohorts), or PostHog being unreachable, leaves the flag at its default.
 *
 * Without PostHog (local development, tests), ORORA_FLAGS switches flags on or
 * off for everyone: ORORA_FLAGS=ask-orora=on.
 */

const DOMAIN = 'orora'
/** How often the server fetches the rules. With PostHog's ETags, about 45 000 of the free million a month. */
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

/** Build the flags from the environment (first use, or tests). */
export function configureFlags(env: Record<string, string | undefined> = process.env): Promise<void> {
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
    setup = { source: 'posthog', posthog, ready: OpenFeature.setProviderAndWait(DOMAIN, provider) }
    if (env.ORORA_FLAGS) console.warn('[flags] PostHog decides the flags; ORORA_FLAGS is ignored.')
    return setup.ready
  }
  if (key || secretKey) console.warn('[flags] PostHog needs both POSTHOG_KEY and POSTHOG_SECRET_KEY; using ORORA_FLAGS until both are set.')
  const rules = parseFlagRules(env.ORORA_FLAGS)
  const flags = Object.fromEntries(
    FLAG_KEYS.map((flag) => {
      const on = rules[flag] ?? FLAGS[flag].default
      return [flag, { variants: { on: true, off: false }, defaultVariant: on ? 'on' : 'off', disabled: false }] as const
    }),
  )
  setup = { source: 'environment', rules, ready: OpenFeature.setProviderAndWait(DOMAIN, new TypedInMemoryProvider(flags)) }
  return setup.ready
}

/** Stops fetching PostHog's rules (tests, or before configuring again). */
export async function closeFlags() {
  const previous = setup
  setup = null
  if (previous?.source === 'posthog') await previous.posthog.shutdown()
}

type Who = Pick<User, 'id' | 'email' | 'demo'> | null

/** Every flag's answer for this account. Signed out, every flag is at its default. */
export async function evaluateFlags(user: Who): Promise<Flags> {
  if (!user) return DEFAULT_FLAGS
  if (!setup) void configureFlags()
  await setup!.ready
  const client = OpenFeature.getClient(DOMAIN)
  // Person properties PostHog's rules can match, here on the server (they're never sent).
  const context: EvaluationContext = { targetingKey: user.id, email: user.email, demo: user.demo === true }
  const answers = await Promise.all(FLAG_KEYS.map(async (key) => [key, await client.getBooleanValue(key, FLAGS[key].default, context)] as const))
  return { ...DEFAULT_FLAGS, ...Object.fromEntries(answers) }
}

export async function flagOn(key: FlagKey, user: Who): Promise<boolean> {
  return (await evaluateFlags(user))[key]
}

/**
 * For the health check: where the flags come from, and whether PostHog's rules
 * have arrived (false means the keys, the host or PostHog itself is wrong, so
 * every flag is at its default). With ORORA_FLAGS, each flag's setting.
 */
export function flagStatus(): { source: 'posthog'; ready: boolean } | { source: 'environment'; flags: Record<FlagKey, string> } {
  if (!setup) void configureFlags()
  const current = setup!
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
  const wait = limiter.take(`flags|${clientIp(request)}`, RULES.addressRequests)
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
