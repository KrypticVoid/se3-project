import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { newDataKey, newRecoveryCode, newSalt, passwordKeys, PBKDF2_ITERATIONS, recoveryKeys, wrapKey } from '~/lib/crypto/keys'
import { DEMO_CREDENTIALS } from '~/lib/demo'
import { handleAuth, store } from './auth-api.server'
import { handleBank } from './bank.server'
import { configureFlags } from './flags.server'

const dir = mkdtempSync(join(tmpdir(), 'orora-bank-'))
process.env.ORORA_DATA_DIR = dir
process.env.ORORA_TRUST_PROXY = 'true'
process.env.ORORA_VAULT_SECRET = 'test-secret-0123456789abcdef-0123456789abcdef'

let address = 0
const nextIp = () => `192.0.2.${++address}`

/** A stand-in for the bank API: answers every request with what it was sent. */
let bankApi: Server
let bankUrl = ''
const seen: { method: string; url: string; headers: IncomingMessage['headers']; body: string }[] = []

let cookie = ''
let demoCookie = ''

async function signIn(email: string, password: string) {
  const prelogin = await handleAuth(
    new Request('http://localhost/api/auth/prelogin', {
      method: 'POST',
      headers: { 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    }),
    'prelogin',
  )
  const { kdf } = (await prelogin.json()) as { kdf: { salt: string; iterations: number } }
  const { authKey } = await passwordKeys(password, kdf)
  const login = await handleAuth(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' },
      body: JSON.stringify({ email, authKey }),
    }),
    'login',
  )
  assert.equal(login.status, 200)
  return login.headers.get('set-cookie')?.split(';')[0] ?? ''
}

before(async () => {
  bankApi = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      seen.push({ method: request.method ?? '', url: request.url ?? '', headers: request.headers, body: Buffer.concat(chunks).toString() })
      response.writeHead(request.url?.startsWith('/v1/transactions') ? 200 : 201, { 'content-type': 'application/json', 'set-cookie': 'bank=secret' })
      response.end(JSON.stringify({ ok: true, path: request.url }))
    })
  })
  await new Promise<void>((resolve) => bankApi.listen(0, '127.0.0.1', resolve))
  bankUrl = `http://127.0.0.1:${(bankApi.address() as AddressInfo).port}/v1`

  const kdf = { salt: newSalt(), iterations: PBKDF2_ITERATIONS }
  const keys = await passwordKeys('bank test password', kdf)
  const raw = newDataKey()
  const recovery = await recoveryKeys(newRecoveryCode())
  const registered = await handleAuth(
    new Request('http://localhost/api/auth/register', {
      method: 'POST',
      headers: { 'cf-connecting-ip': nextIp(), 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Naledi Test',
        email: 'naledi@example.test',
        kdf,
        authKey: keys.authKey,
        passwordKey: await wrapKey(raw, keys.wrapKey, 'password'),
        recoveryAuthKey: recovery.authKey,
        recoveryKey: await wrapKey(raw, recovery.wrapKey, 'recovery'),
      }),
    }),
    'register',
  )
  assert.equal(registered.status, 201)
  cookie = registered.headers.get('set-cookie')?.split(';')[0] ?? ''
  demoCookie = await signIn(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password)
})

after(async () => {
  await new Promise<void>((resolve) => bankApi.close(() => resolve()))
  await (await store()).close()
  rmSync(dir, { recursive: true, force: true })
})

beforeEach(async () => {
  seen.length = 0
  process.env.BANK_API_URL = bankUrl
  process.env.BANK_API_KEY = 'bank-api-key'
  await configureFlags({ ORORA_FLAGS: 'live-bank=on' })
})

function bank(path: string, { method = 'GET', session = cookie, body, type }: { method?: string; session?: string; body?: string; type?: string } = {}) {
  const headers = new Headers({ 'cf-connecting-ip': nextIp() })
  if (session) headers.set('cookie', session)
  if (type) headers.set('content-type', type)
  const [route = ''] = path.split('?')
  return handleBank(new Request(`http://localhost/api/bank/${path}`, { method, headers, body }), route)
}

const code = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code

describe('the live bank', () => {
  it('passes a request to the bank API, with its key and the account, and nothing of the browser’s', async () => {
    const response = await bank('transactions?from=2026-11-01&to=2026-11-30')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true, path: '/v1/transactions?from=2026-11-01&to=2026-11-30' })
    assert.equal(response.headers.get('set-cookie'), null, 'the bank API’s cookies stay with it')
    assert.equal(response.headers.get('cache-control'), 'no-store')

    const [sent] = seen
    assert.equal(sent?.method, 'GET')
    assert.equal(sent?.headers.authorization, 'Bearer bank-api-key')
    assert.match(String(sent?.headers['x-orora-account']), /^usr_/)
    assert.equal(sent?.headers.cookie, undefined, 'the session cookie never leaves ORORA')
  })

  it('passes bodies on, such as a statement upload, with their type', async () => {
    const response = await bank('statements', { method: 'POST', body: 'date,amount\n2026-11-03,-123.45', type: 'text/csv' })
    assert.equal(response.status, 201)
    assert.equal(seen[0]?.headers['content-type'], 'text/csv')
    assert.equal(seen[0]?.body, 'date,amount\n2026-11-03,-123.45')
  })

  it('stops reading an upload at 6 MB, even a chunked one that never says how big it is', async () => {
    const MB = 1024 * 1024
    let pulled = 0
    // 20 MB on offer in 1 MB chunks, with no Content-Length.
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled === 20) return controller.close()
        pulled += 1
        controller.enqueue(new Uint8Array(MB))
      },
    })
    const headers = new Headers({ 'cf-connecting-ip': nextIp(), cookie, 'content-type': 'application/pdf' })
    const chunked = await handleBank(new Request('http://localhost/api/bank/statements', { method: 'POST', headers, body: endless, duplex: 'half' } as RequestInit), 'statements')
    assert.equal(chunked.status, 413)
    assert.equal(await code(chunked), 'too_large')
    assert.ok(pulled <= 8, `read ${pulled} MB of 20 before stopping`)
    assert.equal(seen.length, 0, 'nothing reached the bank API')

    const declared = await handleBank(
      new Request('http://localhost/api/bank/statements', {
        method: 'POST',
        headers: { 'cf-connecting-ip': nextIp(), cookie, 'content-length': String(7 * MB) },
        body: 'x',
      }),
      'statements',
    )
    assert.equal(declared.status, 413, 'a declared size over the cap is refused before reading')
  })

  it('says plainly when no live bank is set up', async () => {
    delete process.env.BANK_API_URL
    const response = await bank('transactions')
    assert.equal(response.status, 503)
    assert.equal(await code(response), 'bank_unavailable')
  })

  it('answers only signed-in accounts with the flag on, and never the demo', async () => {
    assert.equal((await bank('transactions', { session: '' })).status, 401)
    const demo = await bank('transactions', { session: demoCookie })
    assert.equal(demo.status, 403)
    assert.equal(await code(demo), 'simulated_only')
    await configureFlags({ ORORA_FLAGS: 'live-bank=off' })
    const off = await bank('transactions')
    assert.equal(off.status, 403)
    assert.equal(await code(off), 'feature_off')
    assert.equal(seen.length, 0, 'nothing reached the bank API')
  })

  it('keeps requests inside the bank API', async () => {
    for (const path of ['../admin', 'transactions/../../admin', '%2e%2e/admin', 'a//b']) {
      assert.equal((await bank(path)).status, 404, path)
    }
    assert.equal(seen.length, 0)
  })

  it('says so when the bank API doesn’t answer', async () => {
    process.env.BANK_API_URL = 'http://127.0.0.1:9/v1'
    const response = await bank('transactions')
    assert.equal(response.status, 502)
    assert.equal(await code(response), 'bank_unreachable')
  })
})
