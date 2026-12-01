import { editSettings } from '~/lib/spending/backup'
import { accountPreferencesSchema } from '~/lib/spending/schema'
import { openSetting } from '~/lib/spending/sealed'
import { vaultDb } from '~/lib/vault-db'
import { AI_DEFAULTS, newerAi, sameAi } from './mode'
import { getAiChoices, replaceAiChoices } from './mode-store'

/*
 * AI mode follows the account: the choices ride in the account's sealed
 * backup as the 'preferences' setting (src/lib/spending/backup.ts), so the
 * server keeps them without ever reading them. This device's copy
 * (./mode-store.ts) changes first and at once; the backup follows, and other
 * devices take it at their next catch-up with the backup (on opening the app,
 * on coming back to it, on "Sync now"). The demo account's stays on the device.
 *
 * Neither function ever rejects: the choice has already taken effect here,
 * so turning AI off never fails because the server can't be reached.
 */

const warn = (what: string, error: unknown) => console.warn(`[ai] ${what} the AI choice with the backup failed; this device’s stands`, error)

/** Save this device's choices to the backup, unless the backup has newer ones, which are then taken here instead. */
export async function pushAiChoices(userId: string): Promise<void> {
  try {
    let saved = getAiChoices(userId)
    await editSettings(userId, ['preferences'], (current) => {
      saved = newerAi(current.preferences.ai, getAiChoices(userId))
      return { preferences: { ...current.preferences, ai: saved } }
    })
    replaceAiChoices(userId, newerAi(saved, getAiChoices(userId)))
  } catch (error) {
    warn('saving', error)
  }
}

/**
 * After a catch-up with the backup: take its choices if they're newer than
 * this device's (turning AI off here if they say so), or save this device's
 * if they're newer than the backup's (made while it was out of reach).
 */
export async function adoptAiChoices(userId: string): Promise<void> {
  try {
    const stored = (await vaultDb.getStoredSettings(userId)).preferences
    const mine = getAiChoices(userId)
    if (!stored) {
      // Nothing in the backup yet. Choices carried over from before AI mode
      // (never changed since, so changedAt 0) stay on this device only.
      if (mine.changedAt > 0) await pushAiChoices(userId)
      return
    }
    const sealed = await openSetting(userId, 'preferences', stored.envelope, accountPreferencesSchema, { ai: AI_DEFAULTS })
    const winner = newerAi(sealed.ai, mine)
    if (!sameAi(winner, mine)) replaceAiChoices(userId, winner)
    if (!sameAi(winner, sealed.ai)) await pushAiChoices(userId)
  } catch (error) {
    warn('catching up', error)
  }
}
