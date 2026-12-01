import { importDataKey } from './crypto/envelope'
import { importDeviceKey, unwrapKey, wrapKey, type WrappedKey } from './crypto/keys'

// The data key lives in memory only. A copy wrapped by the session's device key (held by the
// server) survives reloads; ending the session deletes the server's half, voiding that copy.
let unlocked: { userId: string; raw: Uint8Array<ArrayBuffer>; key: CryptoKey } | null = null

export class VaultLockedError extends Error {
  constructor() {
    super('Your data is locked. Please sign in again.')
    this.name = 'VaultLockedError'
  }
}

export async function unlock(userId: string, raw: Uint8Array<ArrayBuffer>) {
  // A private copy: lock() zeroes it, and the caller may still be using the bytes it passed.
  const own = raw.slice()
  unlocked = { userId, raw: own, key: await importDataKey(own) }
}

/** Zeroes the raw bytes too; WebCrypto copied them when the key was imported. */
export function lock() {
  unlocked?.raw.fill(0)
  unlocked = null
}

export function vaultKey(userId: string): CryptoKey {
  if (unlocked?.userId !== userId) throw new VaultLockedError()
  return unlocked.key
}

/** For wrapping again under a new password or recovery code. */
export function dataKeyBytes(userId: string): Uint8Array<ArrayBuffer> {
  if (unlocked?.userId !== userId) throw new VaultLockedError()
  return unlocked.raw
}

const slot = (userId: string) => `orora.device-key.${userId}`

export async function rememberOnDevice(userId: string, raw: Uint8Array<ArrayBuffer>, deviceKey: string) {
  const wrapped = await wrapKey(raw, await importDeviceKey(deviceKey), 'device')
  try {
    localStorage.setItem(slot(userId), JSON.stringify(wrapped))
  } catch {
    // Storage blocked: the key lasts until the page is closed.
  }
}

export async function unlockFromDevice(userId: string, deviceKey: string): Promise<boolean> {
  if (unlocked?.userId === userId) return true
  let wrapped: WrappedKey
  try {
    const stored = localStorage.getItem(slot(userId))
    if (!stored) return false
    wrapped = JSON.parse(stored) as WrappedKey
  } catch {
    return false
  }
  try {
    const raw = await unwrapKey(wrapped, await importDeviceKey(deviceKey), 'device')
    await unlock(userId, raw)
    raw.fill(0) // unlock kept its own copy
    return true
  } catch {
    forgetOnDevice(userId)
    return false
  }
}

export function forgetOnDevice(userId: string) {
  try {
    localStorage.removeItem(slot(userId))
  } catch {
    // Nothing stored.
  }
}

/** For a session that ended before the page knew whose it was. Returns the forgotten account ids. */
export function forgetAllOnDevice(): string[] {
  const prefix = slot('')
  const ids: string[] = []
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      ids.push(key.slice(prefix.length))
      localStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing was kept.
  }
  return ids
}
