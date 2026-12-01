import '@tanstack/react-start/server-only'
import { createHash, createHmac } from 'node:crypto'

// A pepper for the stored password and recovery-code hashes, so a stolen accounts database alone
// can't test guesses. ORORA_VAULT_PREVIOUS_SECRETS still verify, and are rehashed at sign-in.

const MIN_SECRET_LENGTH = 32

/** Lets `pnpm dev` run without setup; never used in production. */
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
let cachedSecrets: { current: Secret; all: Secret[] } | null = null

/** Read once; throws SecretConfigError when missing or unsafe. */
export function secrets() {
  if (cachedSecrets) return cachedSecrets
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
  const asSecret = (value: string) => ({ id: fingerprint(value), value: Buffer.from(value, 'utf8') })
  const first = asSecret(current)
  cachedSecrets = { current: first, all: [first, ...previous.map(asSecret)] }
  return cachedSecrets
}

/** For the health check; the reason never includes the secret. */
export function secretStatus(): { ok: true } | { ok: false; reason: string } {
  try {
    secrets()
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'The server secret is not configured.' }
  }
}

/** Under the current secret, for values that must look random but stay stable. */
export const keyedHash = (value: string) => createHmac('sha256', secrets().current.value).update(value).digest()

export function resetSecretsForTests() {
  cachedSecrets = null
}
