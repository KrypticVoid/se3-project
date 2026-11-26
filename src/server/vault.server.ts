import '@tanstack/react-start/server-only'
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import type { z } from 'zod'
import type { Envelope } from '~/lib/spending/schema'

/*
 * The vault: encryption for everything the browser keeps in IndexedDB.
 *
 *  - Master secrets live on the server only. ORORA_VAULT_SECRET seals new data;
 *    ORORA_VAULT_PREVIOUS_SECRETS (comma-separated) can still open older data,
 *    so the secret can be rotated without anyone losing their budgets or goals.
 *    Each envelope records which key sealed it (`k`, a short fingerprint).
 *  - Each customer gets their own 256-bit key per secret, derived with
 *    HKDF-SHA256 from the secret and their user id. Keys never leave the server.
 *  - Records are compressed, then sealed with AES-256-GCM under a fresh 96-bit
 *    nonce. The additional authenticated data binds each record to its owner
 *    and slot ("usr_x|month:2026-11"), so ciphertext can't be swapped between
 *    customers or between months without failing authentication.
 */

const ALGORITHM = 'aes-256-gcm'
const KEY_INFO = 'orora/vault/v1'
const IV_BYTES = 12
const TAG_BYTES = 16
const MIN_SECRET_LENGTH = 32

/** Development fallback so `pnpm dev` works without setup. Never used in production builds. */
const DEV_SECRET = 'orora-dev-vault-secret-not-for-production-use-0001'

export class VaultConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VaultConfigError'
  }
}

type Secret = { id: string; value: Buffer }

const fingerprint = (secret: string) => createHash('sha256').update(secret).digest('hex').slice(0, 8)

function validSecret(value: string | undefined, name: string): string {
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new VaultConfigError(`${name} must be at least ${MIN_SECRET_LENGTH} characters of random data.`)
  }
  if (/replace-with|changeme|example/i.test(value)) {
    throw new VaultConfigError(`${name} still holds the placeholder from .env.example. Generate a real secret.`)
  }
  return value
}

let warned = false
let keyring: { current: Secret; all: Secret[] } | null = null

/** Reads and checks the secrets once. Throws VaultConfigError when they're missing or unsafe. */
function secrets() {
  if (keyring) return keyring
  let current: string
  const configured = process.env.ORORA_VAULT_SECRET
  if (!configured && process.env.NODE_ENV !== 'production') {
    if (!warned) {
      console.warn('[vault] ORORA_VAULT_SECRET is not set; using the development secret.')
      warned = true
    }
    current = DEV_SECRET
  } else {
    current = validSecret(configured, 'ORORA_VAULT_SECRET')
  }
  const previous = (process.env.ORORA_VAULT_PREVIOUS_SECRETS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => validSecret(s, 'ORORA_VAULT_PREVIOUS_SECRETS'))
  const all = [current, ...previous].map((value) => ({ id: fingerprint(value), value: Buffer.from(value, 'utf8') }))
  keyring = { current: all[0]!, all }
  return keyring
}

/** For the health check: is the vault usable, and if not, why not (never the secret itself). */
export function vaultStatus(): { ok: true } | { ok: false; reason: string } {
  try {
    secrets()
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Vault is not configured.' }
  }
}

/** Derivation is ~10 µs, so keys aren't cached (a cache keyed by caller-supplied ids would only grow). */
const keyFor = (secret: Secret, userId: string) =>
  Buffer.from(hkdfSync('sha256', secret.value, Buffer.from(userId, 'utf8'), KEY_INFO, 32))

const aadFor = (userId: string, slot: string) => Buffer.from(`${userId}|${slot}`, 'utf8')

/** Raised when an envelope fails authentication: tampered, swapped, or sealed under an unknown secret. */
export class VaultError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VaultError'
  }
}

export function seal(userId: string, slot: string, value: unknown): Envelope {
  const { current } = secrets()
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, keyFor(current, userId), iv, { authTagLength: TAG_BYTES })
  cipher.setAAD(aadFor(userId, slot))
  const plaintext = deflateRawSync(Buffer.from(JSON.stringify(value), 'utf8'))
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
  return { v: 1, k: current.id, iv: iv.toString('base64'), ct: ciphertext.toString('base64') }
}

function decrypt(secret: Secret, userId: string, slot: string, iv: Buffer, data: Buffer): Buffer {
  const decipher = createDecipheriv(ALGORITHM, keyFor(secret, userId), iv, { authTagLength: TAG_BYTES })
  decipher.setAAD(aadFor(userId, slot))
  decipher.setAuthTag(data.subarray(data.length - TAG_BYTES))
  return Buffer.concat([decipher.update(data.subarray(0, data.length - TAG_BYTES)), decipher.final()])
}

export function open<T>(userId: string, slot: string, envelope: Envelope, schema: z.ZodType<T>): T {
  const { all } = secrets()
  const iv = Buffer.from(envelope.iv, 'base64')
  const data = Buffer.from(envelope.ct, 'base64')
  if (iv.length !== IV_BYTES || data.length < TAG_BYTES) throw new VaultError(`Malformed ${slot}`)

  // Envelopes name their key; old ones without a name try every known key.
  const candidates = envelope.k ? all.filter((s) => s.id === envelope.k) : all
  let json: unknown
  let opened = false
  for (const secret of candidates) {
    try {
      json = JSON.parse(inflateRawSync(decrypt(secret, userId, slot, iv, data)).toString('utf8'))
      opened = true
      break
    } catch {
      // Wrong key or tampered: try the next one, if any.
    }
  }
  if (!opened) throw new VaultError(`Could not open ${slot}`)
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new VaultError(`Unexpected contents in ${slot}`)
  return parsed.data
}

/** True when an envelope was sealed with an older secret and should be re-sealed on next save. */
export function isStale(envelope: Envelope) {
  return envelope.k !== secrets().current.id
}
