import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, wrapKey } from '~/lib/crypto/keys'
import { DEFAULT_FLAGS } from '~/lib/flags'
import { handleAuth, store } from './auth-api.server'
import { closeFlags, configureFlags, evaluateFlags, flagStatus, handleFlags, parseFlagRules } from './flags.server'

const dir = mkdtempSync(join(tmpdir(), 'orora-flags-'))
process.env.ORORA_DATA_DIR = dir
process.env.ORORA_TRUST_PROXY = 'true'
process.env.ORORA_VAULT_SECRET = 'test-secret-0123456789abcdef-0123456789abcdef'

/** What the stand-in PostHog serves at /flags/definitions, and every request it got. */
let definitions: unknown = { flags: [], group_type_mapping: {}, cohorts: {} }
const seen: { url: string; authorization?: string; body: string }[] = []
const posthog = createServer((req: IncomingMessage, res) => {
  let body = ''
  req.on('data', (chunk: Buffer) => (body += chunk.toString()))
  req.on('end', () => {
    seen.push({ url: req.url ?? '', authorization: req.headers.authorization, body })
    if (req.url?.startsWith('/flags/definitions')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(definitions))
    } else res.writeHead(404).end()
  })
})
let host = ''
const PROJECT_KEY = 'phc_test_project'
const SECRET_KEY = 'phs_test_secret'
const withPostHog = (rules: unknown) => {
  definitions = rules
  return configureFlags({ POSTHOG_KEY: PROJECT_KEY, POSTHOG_SECRET_KEY: SECRET_KEY, POSTHOG_HOST: host })
}

/** A flag as PostHog's definitions describe it: condition sets, any of which turns it on. */
const flag = (key: string, groups: { properties?: unknown[]; rollout_percentage: number }[], active = true) => ({
  flags: [{ id: 1, key, active, filters: { groups: groups.map((g) => ({ properties: [], ...g })) } }],
  group_type_mapping: {},
  cohorts: {},
})
const emailIs = (...emails: string[]) => ({ key: 'email', type: 'person', operator: 'exact', value: emails })

before(async () => {
  await new Promise<void>((resolve) => posthog.listen(0, '127.0.0.1', resolve))
  host = `http://127.0.0.1:${(posthog.address() as AddressInfo).port}`
})
after(async () => {
  await closeFlags()
  posthog.close()
  await (await store()).close()
  rmSync(dir, { recursive: true, force: true })
})

const person = (n: number, email = `person${n}@example.test`) => ({ id: `usr_person${n}`, email, demo: false })

describe('feature flags without PostHog (ORORA_FLAGS)', () => {
  it('reads on and off, and skips what it doesn’t understand', () => {
    assert.deepEqual(parseFlagRules(' Ask-Orora = ON '), { 'ask-orora': true })
    assert.deepEqual(parseFlagRules('ask-orora=off'), { 'ask-orora': false })
    assert.deepEqual(parseFlagRules('nope=on,ask-orora=sometimes,ask-orora=25%,'), {})
    assert.deepEqual(parseFlagRules(''), {})
  })

  it('keeps each flag at its default when nothing is set (all off)', async () => {
    await configureFlags({})
    assert.deepEqual(await evaluateFlags(person(1)), DEFAULT_FLAGS)
    assert.deepEqual(DEFAULT_FLAGS, { 'ask-orora': false, 'live-bank': false })
    assert.deepEqual(flagStatus(), { source: 'environment', flags: { 'ask-orora': 'default (off)', 'live-bank': 'default (off)' } })
  })

  it('switches a flag on or off for every account', async () => {
    await configureFlags({ ORORA_FLAGS: 'ask-orora=on' })
    assert.deepEqual(await evaluateFlags(person(1)), { 'ask-orora': true, 'live-bank': false })
    assert.deepEqual(flagStatus(), { source: 'environment', flags: { 'ask-orora': 'on', 'live-bank': 'default (off)' } })
    assert.deepEqual(await evaluateFlags(null), DEFAULT_FLAGS, 'signed out: defaults')
    await configureFlags({ ORORA_FLAGS: 'ask-orora=off,live-bank=on' })
    assert.deepEqual(await evaluateFlags(person(1)), { 'ask-orora': false, 'live-bank': true })
  })

  it('needs both PostHog keys before it uses PostHog', async () => {
    await configureFlags({ POSTHOG_KEY: PROJECT_KEY, ORORA_FLAGS: 'ask-orora=on' })
    assert.equal(flagStatus().source, 'environment')
    assert.equal((await evaluateFlags(person(1)))['ask-orora'], true)
  })
})

describe('feature flags from PostHog', () => {
  it('follows a flag switched on, or off, for everyone', async () => {
    await withPostHog(flag('ask-orora', [{ rollout_percentage: 100 }]))
    assert.deepEqual(flagStatus(), { source: 'posthog', ready: true })
    assert.equal((await evaluateFlags(person(1)))['ask-orora'], true)
    await withPostHog(flag('ask-orora', [{ rollout_percentage: 100 }], false))
    assert.equal((await evaluateFlags(person(1)))['ask-orora'], false)
  })

  it('reaches chosen people by email, and a steady share of everyone else', async () => {
    await withPostHog(flag('ask-orora', [{ properties: [emailIs('beta@example.test')], rollout_percentage: 100 }, { rollout_percentage: 25 }]))
    assert.equal((await evaluateFlags(person(1, 'beta@example.test')))['ask-orora'], true)
    const people = Array.from({ length: 2000 }, (_, n) => person(n))
    const on = await Promise.all(people.map(async (p) => (await evaluateFlags(p))['ask-orora']))
    const share = on.filter(Boolean).length / people.length
    assert.ok(share > 0.21 && share < 0.29, `about a quarter, got ${share}`)
    const again = await Promise.all(people.slice(0, 100).map(async (p) => (await evaluateFlags(p))['ask-orora']))
    assert.deepEqual(again, on.slice(0, 100), 'the same accounts every time')
    assert.deepEqual(await evaluateFlags(null), DEFAULT_FLAGS, 'signed out: defaults')
  })

  it('decides on this server: PostHog only ever gets asked for the rules, never about an account', async () => {
    seen.length = 0
    await withPostHog(flag('ask-orora', [{ properties: [emailIs('beta@example.test')], rollout_percentage: 100 }]))
    for (let n = 0; n < 20; n++) await evaluateFlags(person(n))
    await evaluateFlags(person(99, 'beta@example.test'))
    await closeFlags()
    assert.ok(seen.length > 0)
    for (const request of seen) {
      assert.match(request.url, /^\/flags\/definitions\?token=phc_test_project(&|$)/)
      assert.equal(request.authorization, `Bearer ${SECRET_KEY}`)
      assert.equal(request.body, '')
      assert.doesNotMatch(request.url, /usr_|example\.test/)
    }
  })

  it('keeps every flag at its default when PostHog can’t decide or can’t be reached', async () => {
    // A flag PostHog hasn't been told about.
    await withPostHog({ flags: [], group_type_mapping: {}, cohorts: {} })
    assert.deepEqual(await evaluateFlags(person(1)), DEFAULT_FLAGS)
    // A rule that only PostHog's servers can decide (a static cohort): not sent there, so off.
    await withPostHog({
      flags: [{ id: 1, key: 'ask-orora', active: true, filters: { groups: [{ properties: [{ key: 'id', type: 'cohort', value: 7 }], rollout_percentage: 100 }] } }],
      group_type_mapping: {},
      cohorts: {},
    })
    seen.length = 0
    assert.deepEqual(await evaluateFlags(person(1)), DEFAULT_FLAGS)
    assert.ok(seen.every((r) => r.url.startsWith('/flags/definitions')))
    // Nothing listening.
    const closed = createServer()
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve))
    const port = (closed.address() as AddressInfo).port
    await new Promise((resolve) => closed.close(resolve))
    await configureFlags({ POSTHOG_KEY: PROJECT_KEY, POSTHOG_SECRET_KEY: SECRET_KEY, POSTHOG_HOST: `http://127.0.0.1:${port}` })
    assert.deepEqual(flagStatus(), { source: 'posthog', ready: false })
    assert.deepEqual(await evaluateFlags(person(1)), DEFAULT_FLAGS)
  })

  it('tells a browser its account’s answers', async () => {
    const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
    const keys = await passwordKeys('flags test password', kdf)
    const recovery = await recoveryKeys(newRecoveryCode())
    const raw = newDataKey()
    const registered = await handleAuth(
      new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.10' },
        body: JSON.stringify({
          name: 'Beta Tester',
          email: 'beta@example.test',
          kdf,
          authKey: keys.authKey,
          passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
          recoveryAuthKey: recovery.authKey,
          recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
        }),
      }),
      'register',
    )
    const cookie = registered.headers.get('set-cookie')!.split(';')[0]!
    await withPostHog(flag('ask-orora', [{ properties: [emailIs('beta@example.test')], rollout_percentage: 100 }]))
    const ask = (withCookie: boolean) =>
      handleFlags(new Request('http://localhost/api/flags', { headers: withCookie ? { cookie, 'cf-connecting-ip': '192.0.2.11' } : { 'cf-connecting-ip': '192.0.2.12' } }))
    const signedIn = await ask(true)
    assert.equal(signedIn.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await signedIn.json(), { flags: { 'ask-orora': true, 'live-bank': false } })
    assert.deepEqual(await (await ask(false)).json(), { flags: { 'ask-orora': false, 'live-bank': false } })
  })
})
