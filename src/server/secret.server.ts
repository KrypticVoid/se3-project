import '@tanstack/react-start/server-only'
import { createHash, createHmac } from 'node:crypto'

/*
 * The server secret: a pepper for the stored password and recovery-code hashes,
 * so a copy of the accounts database alone can't be used to test guesses.
 * It never touches customer data, which the server can't read at all.
 *
 *  - ORORA_VAULT_SECRET is the current secret; ORORA_VAULT_PREVIOUS_SECRETS
 *    (comma-separated) still verify hashes made with older ones, and those are
 *    re-made with the current secret at the next sign-in. Each hash names the
 *    secret it used (a short fingerprint).
 *  - Changing ORORA_VAULT_SECRET in place, without listing the old one as a
 *    previous secret, makes every existing password stop working.
 */

const MIN_SECRET_LENGTH = 32

/** Development fallback so `pnpm dev` works without setup. Never used in production builds. */
const DEV_SECRET = 'orora-dev-vault-secret-not-for-production-use-0001'

export class SecretConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SecretConfigError'
  }
}

export type Secret = { id: string; value: Buffer }

const fingerprint = (secret: string) => createHash('sha256').update(secret).digest('hex').slice(0, 8)

function validSecret(value: string | undefined, name: string): string {
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new SecretConfigError(`${name} must be at least ${MIN_SECRET_LENGTH} characters of random data.`)
  }
  if (/replace-with|changeme|example/i.test(value)) {
    throw new SecretConfigError(`${name} still holds the placeholder from .env.example. Generate a real secret.`)
  }
  return value
}

let warned = false
let keyring: { current: Secret; all: Secret[] } | null = null

/** Reads and checks the secrets once. Throws SecretConfigError when they're missing or unsafe. */
export function secrets() {
  if (keyring) return keyring
  let current: string
  const configured = process.env.ORORA_VAULT_SECRET
  if (!configured && process.env.NODE_ENV !== 'production') {
    if (!warned) {
      console.warn('[secret] ORORA_VAULT_SECRET is not set; using the development secret.')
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

/** For the health check: is the secret usable, and if not, why not (never the secret itself). */
export function secretStatus(): { ok: true } | { ok: false; reason: string } {
  try {
    secrets()
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'The server secret is not configured.' }
  }
}

/** A keyed hash of `value` under the current secret, for values that must look random but stay stable. */
export const keyedHash = (value: string) => createHmac('sha256', secrets().current.value).update(value).digest()

/** Tests only: forget the cached secrets so changed environment variables are read again. */
export function resetSecretsForTests() {
  keyring = null
}
