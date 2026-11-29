import { importDataKey } from './crypto/envelope'
import { importDeviceKey, unwrapKey, wrapKey, type WrappedKey } from './crypto/keys'

/*
 * The signed-in account's data key, unlocked in memory only.
 *
 * So that reloading the page doesn't ask for the password again, this device
 * also keeps the data key wrapped by the session's device key, which only the
 * server holds and hands back to this browser's session cookie. Signing out,
 * or the session ending, deletes the server's half, leaving that copy useless.
 */

let unlocked: { userId: string; raw: Uint8Array<ArrayBuffer>; key: CryptoKey } | null = null

/** The data key isn't unlocked for this account (signed out, or another account). */
export class VaultLockedError extends Error {
  constructor() {
    super('Your data is locked. Please sign in again.')
    this.name = 'VaultLockedError'
  }
}

export async function unlock(userId: string, raw: Uint8Array<ArrayBuffer>) {
  unlocked = { userId, raw, key: await importDataKey(raw) }
}

export function lock() {
  unlocked = null
}

/** The key that seals and opens this account's records. */
export function vaultKey(userId: string): CryptoKey {
  if (unlocked?.userId !== userId) throw new VaultLockedError()
  return unlocked.key
}

/** The raw data key, to wrap again under a new password or recovery code. */
export function dataKeyBytes(userId: string): Uint8Array<ArrayBuffer> {
  if (unlocked?.userId !== userId) throw new VaultLockedError()
  return unlocked.raw
}

/* ------------------------------------------------------------ device copy */

const slot = (userId: string) => `orora.device-key.${userId}`

/** Keep the data key on this device, wrapped by the session's device key. */
export async function rememberOnDevice(userId: string, raw: Uint8Array<ArrayBuffer>, deviceKey: string) {
  const wrapped = await wrapKey(raw, await importDeviceKey(deviceKey), 'device')
  try {
    localStorage.setItem(slot(userId), JSON.stringify(wrapped))
  } catch {
    // Storage blocked: the key lasts until the page is closed.
  }
}

/** Unlock from this device's copy with the session's device key. False when there's no usable copy. */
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
    await unlock(userId, await unwrapKey(wrapped, await importDeviceKey(deviceKey), 'device'))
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
