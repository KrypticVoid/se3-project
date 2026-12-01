import { editSettings } from '~/lib/spending/backup'
import { accountPreferencesSchema } from '~/lib/spending/schema'
import { openSetting } from '~/lib/spending/sealed'
import { vaultDb } from '~/lib/vault-db'
import { AI_DEFAULTS, newerAi, sameAi } from './mode'
import { getAiChoices, replaceAiChoices } from './mode-store'

// Neither function rejects: the choice already took effect here, so turning AI off can't fail offline.

const warn = (what: string, error: unknown) => console.warn(`[ai] ${what} the AI choice with the backup failed; this device’s stands`, error)

/** Unless the backup has newer choices, which are then taken here instead. */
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

/** After a backup catch-up: take its choices if newer, or save this device's if they're newer. */
export async function adoptAiChoices(userId: string): Promise<void> {
  try {
    const stored = (await vaultDb.getStoredSettings(userId)).preferences
    const mine = getAiChoices(userId)
    if (!stored) {
      // Nothing backed up yet; carried-over choices (changedAt 0) stay on this device only.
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
