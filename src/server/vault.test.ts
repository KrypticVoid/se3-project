import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { open, seal, VaultError } from './vault.server'

const anything = { safeParse: (value: unknown) => ({ success: true as const, data: value }) } as never
const rows = [{ id: 'tx_1', merchant: 'Woolworths Food', amount: -54_321 }]

describe('vault', () => {
  it('round-trips a record for its owner and slot', () => {
    const envelope = seal('usr_test', 'month:2026-11', rows)
    assert.deepEqual(open('usr_test', 'month:2026-11', envelope, anything), rows)
  })

  it('never shows plaintext and uses a fresh nonce each time', () => {
    const a = seal('usr_test', 'month:2026-11', rows)
    const b = seal('usr_test', 'month:2026-11', rows)
    assert.notEqual(a.iv, b.iv)
    assert.ok(!JSON.stringify(a).includes('Woolworths'))
  })

  it('rejects tampering, swapped slots and other customers', () => {
    const envelope = seal('usr_test', 'month:2026-11', rows)
    const bytes = Buffer.from(envelope.ct, 'base64')
    bytes[0] = bytes[0]! ^ 1
    assert.throws(() => open('usr_test', 'month:2026-11', { ...envelope, ct: bytes.toString('base64') }, anything), VaultError)
    assert.throws(() => open('usr_test', 'month:2026-10', envelope, anything), VaultError)
    assert.throws(() => open('usr_other', 'month:2026-11', envelope, anything), VaultError)
  })
})

/** A fresh copy of the module, so it re-reads the secrets from the environment. */
const freshVault = (tag: string) => import(`./vault.server.ts?${tag}`) as Promise<typeof import('./vault.server')>

describe('vault key rotation', () => {
  it('opens data sealed under a previous secret', async () => {
    const before = { ...process.env }
    try {
      process.env.ORORA_VAULT_SECRET = 'old-secret-0123456789abcdef-0123456789abcdef'
      const { seal: sealOld } = await freshVault('old')
      const envelope = sealOld('usr_rot', 'setting:budgets', [{ id: 'b1' }])

      process.env.ORORA_VAULT_SECRET = 'new-secret-0123456789abcdef-0123456789abcdef'
      process.env.ORORA_VAULT_PREVIOUS_SECRETS = 'old-secret-0123456789abcdef-0123456789abcdef'
      const fresh = await freshVault('new')
      assert.deepEqual(fresh.open('usr_rot', 'setting:budgets', envelope, anything), [{ id: 'b1' }])
      assert.equal(fresh.isStale(envelope), true)

      process.env.ORORA_VAULT_PREVIOUS_SECRETS = ''
      const forgotten = await freshVault('forgotten')
      assert.throws(() => forgotten.open('usr_rot', 'setting:budgets', envelope, anything), forgotten.VaultError)
    } finally {
      process.env = before
    }
  })

  it('refuses the .env.example placeholder in production', async () => {
    const before = { ...process.env }
    try {
      process.env.NODE_ENV = 'production'
      process.env.ORORA_VAULT_SECRET = 'replace-with-a-long-random-string-of-at-least-32-chars'
      const { vaultStatus } = await freshVault('placeholder')
      assert.equal(vaultStatus().ok, false)
    } finally {
      process.env = before
    }
  })
})
