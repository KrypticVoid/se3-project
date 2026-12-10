import type { z } from 'zod'
import { open, seal, VaultError } from '~/lib/crypto/envelope'
import { vaultKey } from '~/lib/keyring'
import * as messages from '~/paraglide/messages.js'
import type { Envelope, SettingName } from './schema'

/** The device copy won't open with this account's key (or was tampered with). */
export class VaultUnreadableError extends Error {
  constructor() {
    super(messages.error_vault_unreadable())
    this.name = 'VaultUnreadableError'
  }
}

export const settingSlot = (name: SettingName) => `setting:${name}`

export const sealSetting = (userId: string, name: SettingName, value: unknown) => seal(vaultKey(userId), userId, settingSlot(name), value)

/** One that won't open stops the change rather than being overwritten. */
export async function openSetting<T>(userId: string, name: SettingName, envelope: Envelope | undefined, schema: z.ZodType<T>, fallback: T) {
  if (!envelope) return fallback
  try {
    return await open(vaultKey(userId), userId, settingSlot(name), envelope, schema)
  } catch (error) {
    if (error instanceof VaultError) throw new VaultUnreadableError()
    throw error
  }
}

/** Best effort: on-device data may hold changes the backup doesn't have yet. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}
