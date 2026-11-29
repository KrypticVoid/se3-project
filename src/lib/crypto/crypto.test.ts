import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fromBase64, toBase64 } from './bytes'
import { importDataKey, open, seal, VaultError } from './envelope'
import {
  KeyMismatchError,
  newDataKey,
  newRecoveryCode,
  newSalt,
  parseRecoveryCode,
  passwordKeys,
  recoveryKeys,
  unwrapKey,
  wrapKey,
} from './keys'

const anything = { safeParse: (value: unknown) => ({ success: true as const, data: value }) } as never
const rows = [{ id: 'tx_1', merchant: 'Woolworths Food', amount: -54_321 }]
// Fewer rounds than real accounts, to keep the tests quick; the maths is the same.
const kdf = { salt: newSalt(), iterations: 1_000 }

describe('envelopes', () => {
  it('round-trip a record for its owner and slot', async () => {
    const key = await importDataKey(newDataKey())
    const envelope = await seal(key, 'usr_test', 'month:2026-11', rows)
    assert.deepEqual(await open(key, 'usr_test', 'month:2026-11', envelope, anything), rows)
  })

  it('never show plaintext and use a fresh nonce each time', async () => {
    const key = await importDataKey(newDataKey())
    const a = await seal(key, 'usr_test', 'month:2026-11', rows)
    const b = await seal(key, 'usr_test', 'month:2026-11', rows)
    assert.notEqual(a.iv, b.iv)
    assert.ok(!JSON.stringify(a).includes('Woolworths'))
  })

  it('reject tampering, swapped slots, other accounts and other keys', async () => {
    const key = await importDataKey(newDataKey())
    const envelope = await seal(key, 'usr_test', 'month:2026-11', rows)
    const bytes = fromBase64(envelope.ct)
    bytes[0] = bytes[0]! ^ 1
    await assert.rejects(open(key, 'usr_test', 'month:2026-11', { ...envelope, ct: toBase64(bytes) }, anything), VaultError)
    await assert.rejects(open(key, 'usr_test', 'month:2026-10', envelope, anything), VaultError)
    await assert.rejects(open(key, 'usr_other', 'month:2026-11', envelope, anything), VaultError)
    await assert.rejects(open(await importDataKey(newDataKey()), 'usr_test', 'month:2026-11', envelope, anything), VaultError)
  })
})

describe('account keys', () => {
  it('derive the same keys from the same password and salt, and different ones otherwise', async () => {
    const a = await passwordKeys('correct horse', kdf)
    const b = await passwordKeys('correct horse', kdf)
    const c = await passwordKeys('correct horsf', kdf)
    const d = await passwordKeys('correct horse', { ...kdf, salt: newSalt() })
    assert.equal(a.authKey, b.authKey)
    assert.notEqual(a.authKey, c.authKey)
    assert.notEqual(a.authKey, d.authKey)
    assert.match(a.authKey, /^[A-Za-z0-9+/]{43}=$/)
  })

  it('unlock the data key only with the right password', async () => {
    const raw = newDataKey()
    const wrapped = await wrapKey(raw, (await passwordKeys('correct horse', kdf)).wrapKey, 'password')
    assert.deepEqual(await unwrapKey(wrapped, (await passwordKeys('correct horse', kdf)).wrapKey, 'password'), raw)
    await assert.rejects(unwrapKey(wrapped, (await passwordKeys('wrong', kdf)).wrapKey, 'password'), KeyMismatchError)
  })

  it('keep each wrapped copy to its purpose', async () => {
    const { wrapKey: key } = await passwordKeys('correct horse', kdf)
    const wrapped = await wrapKey(newDataKey(), key, 'password')
    await assert.rejects(unwrapKey(wrapped, key, 'device'), KeyMismatchError)
  })

  it('never send the wrap key: the auth key is unrelated to it', async () => {
    const { authKey, wrapKey: key } = await passwordKeys('correct horse', kdf)
    const raw = newDataKey()
    const wrapped = await wrapKey(raw, key, 'password')
    const asKey = await globalThis.crypto.subtle.importKey('raw', fromBase64(authKey), 'AES-GCM', false, ['decrypt'])
    await assert.rejects(unwrapKey(wrapped, asKey, 'password'), KeyMismatchError)
  })
})

describe('recovery codes', () => {
  it('look like six groups of four and read back however they are typed', () => {
    const code = newRecoveryCode()
    assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/)
    const typed = ` ${code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l')} `
    assert.deepEqual(parseRecoveryCode(typed), parseRecoveryCode(code))
  })

  it('reject anything that is not a code', () => {
    assert.equal(parseRecoveryCode('hello'), null)
    assert.equal(parseRecoveryCode('AAAA-AAAA-AAAA-AAAA-AAAA-AAAU'), null)
  })

  it('unlock the data key on their own', async () => {
    const code = newRecoveryCode()
    const raw = newDataKey()
    const wrapped = await wrapKey(raw, (await recoveryKeys(code)).wrapKey, 'recovery')
    assert.deepEqual(await unwrapKey(wrapped, (await recoveryKeys(code.toLowerCase())).wrapKey, 'recovery'), raw)
    await assert.rejects(unwrapKey(wrapped, (await recoveryKeys(newRecoveryCode())).wrapKey, 'recovery'), KeyMismatchError)
  })
})
