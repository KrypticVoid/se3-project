import type { z } from 'zod'
import { open, seal, VaultError } from '~/lib/crypto/envelope'
import { vaultKey } from '~/lib/keyring'
import type { Envelope, SettingName } from './schema'

// Sealing and opening the customer's settings with the account's data key, in
// this browser. Shared by the device store (./client.ts) and the backup (./backup.ts).

/** The device copy won't open with this account's key (or was tampered with). */
export class VaultUnreadableError extends Error {
  constructor() {
    super('The data on this device can’t be opened any more.')
    this.name = 'VaultUnreadableError'
  }
}

export const settingSlot = (name: SettingName) => `setting:${name}`

export const sealSetting = (userId: string, name: SettingName, value: unknown) => seal(vaultKey(userId), userId, settingSlot(name), value)

/** Open a sealed setting; one that won't open stops the change instead of overwriting it. */
export async function openSetting<T>(userId: string, name: SettingName, envelope: Envelope | undefined, schema: z.ZodType<T>, fallback: T) {
  if (!envelope) return fallback
  try {
    return await open(vaultKey(userId), userId, settingSlot(name), envelope, schema)
  } catch (error) {
    if (error instanceof VaultError) throw new VaultUnreadableError()
    throw error
  }
}

/**
 * Ask the browser not to clear on-device data under storage pressure (it holds
 * changes the backup may not have yet, and the demo account's). Best effort.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}
