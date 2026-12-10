import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { importDataKey, open, seal } from '~/lib/crypto/envelope'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, wrapKey } from '~/lib/crypto/keys'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import { accountPreferencesSchema, goalsSchema, type Envelope } from '~/lib/spending/schema'
import { handleAuth, store } from './auth-api.server'
import { handleBackup } from './backup-api.server'

const dir = mkdtempSync(join(tmpdir(), 'orora-backup-'))
process.env.ORORA_DATA_DIR = dir
process.env.ORORA_TRUST_PROXY = 'true'
process.env.ORORA_VAULT_SECRET = 'test-secret-0123456789abcdef-0123456789abcdef'
after(async () => {
  await (await store()).close()
  rmSync(dir, { recursive: true, force: true })
})

let address = 0
const nextIp = () => `198.51.100.${++address}`

type Reply = { status: number; body: any }

async function backup(method: 'GET' | 'PUT' | 'DELETE', cookie?: string, { body, have }: { body?: unknown; have?: string } = {}): Promise<Reply> {
  const headers = new Headers({ 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' })
  if (cookie) headers.set('cookie', cookie)
  const url = `http://localhost/api/backup${have !== undefined ? `?have=${have}` : ''}`
  const response = await handleBackup(new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }))
  return { status: response.status, body: await response.json() }
}

async function auth(path: string, body: unknown, cookie?: string) {
  const headers = new Headers({ 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' })
  if (cookie) headers.set('cookie', cookie)
  const method = path === 'me' ? 'DELETE' : 'POST'
  const response = await handleAuth(new Request(`http://localhost/api/auth/${path}`, { method, headers, body: JSON.stringify(body) }), path)
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] }
}

const raw = newDataKey()
let key: CryptoKey
let cookie = ''
let userId = ''
let authKey = ''

before(async () => {
  key = await importDataKey(raw)
  const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
  const keys = await passwordKeys('backup test password', kdf)
  authKey = keys.authKey
  const recovery = await recoveryKeys(newRecoveryCode())
  const headers = new Headers({ 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' })
  const response = await handleAuth(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Sipho Test',
        email: 'sipho@example.test',
        kdf,
        authKey: keys.authKey,
        passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
        recoveryAuthKey: recovery.authKey,
        recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
      }),
    }),
    'register',
  )
  assert.equal(response.status, 201)
  cookie = response.headers.get('set-cookie')!.split(';')[0]!
  userId = ((await response.json()) as { user: { id: string } }).user.id
})

const goals = (name: string) => [{ id: 'goal_1', name, kind: 'save', target: 1_000_000, startAmount: 0, createdAt: '2026-11-01' }]
const sealGoals = (name: string): Promise<Envelope> => seal(key, userId, 'setting:goals', goals(name))

describe('the account backup', () => {
  it('needs a session', async () => {
    assert.equal((await backup('GET')).status, 401)
    assert.equal((await backup('PUT', undefined, { body: { items: [] } })).status, 401)
  })

  it('starts empty, and keeps a first save at version 1', async () => {
    const empty = await backup('GET', cookie, { have: '' })
    assert.equal(empty.status, 200)
    assert.equal(empty.body.enabled, true)
    assert.deepEqual(empty.body.versions, { budgets: 0, goals: 0, overrides: 0, manual: 0, statements: 0, preferences: 0, hidden: 0, goalLinks: 0 })
    assert.deepEqual(empty.body.items, [])

    const saved = await backup('PUT', cookie, { body: { items: [{ name: 'goals', baseVersion: 0, envelope: await sealGoals('Car') }] } })
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.body.versions, { goals: 1 })
  })

  it('hands back only what differs from the copies a device has, still sealed', async () => {
    assert.deepEqual((await backup('GET', cookie, { have: 'goals.1' })).body.items, [])
    const behind = await backup('GET', cookie, { have: 'goals.0' })
    assert.equal(behind.body.items.length, 1)
    assert.equal(behind.body.items[0].version, 1)
    // The same ciphertext comes back, and only the data key opens it.
    const opened = await open(key, userId, 'setting:goals', behind.body.items[0].envelope, goalsSchema)
    assert.equal(opened[0]!.name, 'Car')
    // A device whose copy is newer than the backup's (the backup lost it) is told so.
    const ahead = await backup('GET', cookie, { have: 'budgets.4' })
    assert.deepEqual(
      ahead.body.items.find((item: { name: string }) => item.name === 'budgets'),
      { name: 'budgets', version: 0, envelope: null },
    )
  })

  it('refuses a save made from an old version, and hands back the current copy', async () => {
    const stale = await backup('PUT', cookie, { body: { items: [{ name: 'goals', baseVersion: 0, envelope: await sealGoals('Bike') }] } })
    assert.equal(stale.status, 409)
    assert.equal(stale.body.error.code, 'conflict')
    assert.equal(stale.body.current[0].version, 1)
    assert.equal((await open(key, userId, 'setting:goals', stale.body.current[0].envelope, goalsSchema))[0]!.name, 'Car')

    const next = await backup('PUT', cookie, { body: { items: [{ name: 'goals', baseVersion: 1, envelope: await sealGoals('Bike') }] } })
    assert.deepEqual(next.body.versions, { goals: 2 })
  })

  it('saves several settings whole or not at all', async () => {
    const manual = await seal(key, userId, 'setting:manual', [])
    const refused = await backup('PUT', cookie, {
      body: {
        items: [
          { name: 'manual', baseVersion: 0, envelope: manual },
          { name: 'goals', baseVersion: 1, envelope: await sealGoals('Boat') },
        ],
      },
    })
    assert.equal(refused.status, 409)
    assert.deepEqual(
      refused.body.current.map((item: { name: string; version: number }) => [item.name, item.version]),
      [
        ['manual', 0],
        ['goals', 2],
      ],
    )
    assert.equal((await backup('GET', cookie, { have: 'goals.2' })).body.versions.manual, 0, 'the first item was rolled back')
  })

  it('keeps the AI choice sealed like any other setting', async () => {
    const ai = { on: false, read: true, sort: false, changedAt: 1_765_000_000_000 }
    const envelope = await seal(key, userId, 'setting:preferences', { ai })
    const saved = await backup('PUT', cookie, { body: { items: [{ name: 'preferences', baseVersion: 0, envelope }] } })
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.body.versions, { preferences: 1 })
    const pulled = await backup('GET', cookie, { have: 'preferences.0' })
    const item = pulled.body.items.find((entry: { name: string }) => entry.name === 'preferences')
    // The server holds only ciphertext: the choice doesn't appear in what it stored or sends back.
    assert.ok(!JSON.stringify(await (await store()).backups(userId)).includes('changedAt'))
    assert.deepEqual((await open(key, userId, 'setting:preferences', item.envelope, accountPreferencesSchema)).ai, ai)
  })

  it('takes only well-formed envelopes for known settings', async () => {
    const envelope = await sealGoals('Car')
    for (const items of [
      [],
      [{ name: 'accounts', baseVersion: 0, envelope }],
      [{ name: 'goals', baseVersion: 2, envelope: { ...envelope, ct: 'not base64!' } }],
      [{ name: 'goals', baseVersion: 2, envelope: { v: 1, iv: envelope.iv, ct: envelope.ct } }],
      [
        { name: 'goals', baseVersion: 2, envelope },
        { name: 'goals', baseVersion: 2, envelope },
      ],
    ]) {
      assert.equal((await backup('PUT', cookie, { body: { items } })).status, 400, JSON.stringify(items).slice(0, 80))
    }
  })

  it('refuses a save that would take the account past its backup space', async () => {
    const big = { ...(await sealGoals('Big')), ct: 'A'.repeat(1_400_000) }
    const { versions } = (await backup('GET', cookie, { have: '' })).body
    const save = (names: string[]) => backup('PUT', cookie, { body: { items: names.map((name) => ({ name, baseVersion: versions[name], envelope: big })) } })
    assert.equal((await save(['budgets', 'overrides'])).status, 200)
    assert.equal((await save(['manual', 'statements'])).status, 200)
    const full = await save(['preferences', 'hidden'])
    assert.equal(full.status, 413)
    assert.equal(full.body.error.code, 'backup_full')
  })

  it('keeps nothing for the shared demo account', async () => {
    const prelogin = await handleAuth(
      new Request('http://localhost/api/auth/prelogin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': nextIp() },
        body: JSON.stringify({ email: DEMO_CREDENTIALS.email }),
      }),
      'prelogin',
    )
    const { kdf } = (await prelogin.json()) as { kdf: { salt: string; iterations: number } }
    const keys = await passwordKeys(DEMO_CREDENTIALS.password, kdf)
    const login = await auth('login', { email: DEMO_CREDENTIALS.email, authKey: keys.authKey })
    assert.equal(login.status, 200)
    const status = await backup('GET', login.cookie, { have: '' })
    assert.equal(status.body.enabled, false)
    const refused = await backup('PUT', login.cookie, { body: { items: [{ name: 'goals', baseVersion: 0, envelope: await sealGoals('Car') }] } })
    assert.equal(refused.status, 403)
    assert.equal(refused.body.error.code, 'demo_locked')
  })

  it('goes when the account is closed', async () => {
    assert.equal((await auth('me', { authKey }, cookie)).status, 204)
    assert.deepEqual(await (await store()).backups(userId), [])
  })
})
