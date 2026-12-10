import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fromBase64, toBase64, utf8 } from './bytes'
import { importDataKey, MAX_PADDED, open, paddedLength, padmeLength, seal, VaultError } from './envelope'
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
    const first = await seal(key, 'usr_test', 'month:2026-11', rows)
    const second = await seal(key, 'usr_test', 'month:2026-11', rows)
    assert.notEqual(first.iv, second.iv)
    assert.ok(!JSON.stringify(first).includes('Woolworths'))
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

/** Bytes the server stores for an envelope: base64 decoded, less GCM's 16-byte tag. */
const sealedBytes = (ciphertext: string) => fromBase64(ciphertext).length - 16

/** Repeatable pseudo-random bytes (xorshift32). */
function noise(length: number, seed = 0x9e3779b9) {
  const bytes = new Uint8Array(length)
  let x = seed
  for (let i = 0; i < length; i++) {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    bytes[i] = x & 0xff
  }
  return bytes
}

/** An envelope as ORORA sealed them before padding (version 2): compressed, encrypted, nothing else. */
async function sealVersion2(key: CryptoKey, userId: string, slot: string, value: unknown) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const compressed = new Uint8Array(
    await new Response(new Blob([utf8(JSON.stringify(value))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer(),
  )
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`${userId}|${slot}`) }, key, compressed)
  return { v: 2 as const, iv: toBase64(iv), ct: toBase64(new Uint8Array(ciphertext)) }
}

describe('padding', () => {
  it('rounds lengths the Padmé way', () => {
    assert.equal(padmeLength(0), 0)
    assert.equal(padmeLength(1), 1)
    assert.equal(padmeLength(9), 10)
    assert.equal(padmeLength(1000), 1024)
    assert.equal(padmeLength(1025), 1088)
    assert.equal(padmeLength(100_000), 100_352)
    assert.equal(padmeLength(1_000_000), 1_015_808)
  })

  it('never shrinks, costs at most 12%, and leaves a padded length as it is', () => {
    for (let length = 2; length < 300_000; length += 7) {
      const padded = padmeLength(length)
      assert.ok(padded >= length)
      assert.ok(padded - length <= length * 0.12, `${length} → ${padded}`)
      assert.equal(padmeLength(padded), padded)
    }
  })

  it('leaves only a few sizes in each doubling', () => {
    // Every length from just over one power of two up to the next.
    const sizes = (from: number, to: number) => new Set(Array.from({ length: to - from + 1 }, (_, i) => padmeLength(from + i))).size
    assert.equal(sizes(1025, 2048), 16)
    assert.equal(sizes(65_537, 131_072), 32)
  })

  it('makes every small record the same size, and stays inside the envelope limit', () => {
    assert.equal(paddedLength(0), 256)
    assert.equal(paddedLength(200), 256)
    // Four bytes of length go in front: 1 000 fits 1 024, 1 021 doesn't.
    assert.equal(paddedLength(1000), 1024)
    assert.equal(paddedLength(1021), 1088)
    // Near the limit, padding stops at it rather than pushing a record over.
    assert.equal(paddedLength(MAX_PADDED - 100), MAX_PADDED)
    assert.equal(paddedLength(MAX_PADDED + 100), MAX_PADDED + 104)
  })
})

describe('padded envelopes', () => {
  it('seal records of slightly different sizes to the same length', async () => {
    const key = await importDataKey(newDataKey())
    // Noise barely compresses, so each extra character is an extra byte before padding. Seeded, so the
    // compressed sizes are the same every run and never straddle a padding step.
    const text = (size: number) => toBase64(noise(size))
    const first = await seal(key, 'usr_test', 'setting:goals', { note: text(1200) })
    const second = await seal(key, 'usr_test', 'setting:goals', { note: text(1230) })
    assert.equal(first.v, 3)
    assert.equal(sealedBytes(first.ct), sealedBytes(second.ct))
    assert.equal(sealedBytes((await seal(key, 'usr_test', 'setting:goals', [])).ct), 256)
  })

  it('still open records sealed before padding', async () => {
    const key = await importDataKey(newDataKey())
    const old = await sealVersion2(key, 'usr_test', 'setting:goals', rows)
    assert.deepEqual(await open(key, 'usr_test', 'setting:goals', old, anything), rows)
  })

  it('refuse a record whose version was changed', async () => {
    const key = await importDataKey(newDataKey())
    const padded = await seal(key, 'usr_test', 'setting:goals', rows)
    await assert.rejects(open(key, 'usr_test', 'setting:goals', { ...padded, v: 2 }, anything), VaultError)
    const old = await sealVersion2(key, 'usr_test', 'setting:goals', rows)
    await assert.rejects(open(key, 'usr_test', 'setting:goals', { ...old, v: 3 }, anything), VaultError)
  })
})

describe('account keys', () => {
  it('derive the same keys from the same password and salt, and different ones otherwise', async () => {
    const keys = await passwordKeys('correct horse', kdf)
    const sameKeys = await passwordKeys('correct horse', kdf)
    const typoKeys = await passwordKeys('correct horsf', kdf)
    const saltedKeys = await passwordKeys('correct horse', { ...kdf, salt: newSalt() })
    assert.equal(keys.authKey, sameKeys.authKey)
    assert.notEqual(keys.authKey, typoKeys.authKey)
    assert.notEqual(keys.authKey, saltedKeys.authKey)
    assert.match(keys.authKey, /^[A-Za-z0-9+/]{43}=$/)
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
