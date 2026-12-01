import { z } from 'zod'

/*
 * AI mode: the customer's own switch for ORORA's AI, above the ask-orora
 * feature flag (src/lib/flags.ts). The flag says whether the account may have
 * it; this says whether the customer wants it. Plain functions, so the rules
 * can be pinned down by tests (mode.test.ts); the store is ./mode-store.ts.
 *
 * The master switch sits above two choices that keep their own consent:
 * - `read`: ORORA's read on the overview. Null until the customer answers the
 *   offer; nothing is sent before a yes.
 * - `sort`: sort a statement's new purchases with AI as soon as it's read.
 * Turning the switch on never answers either of them, and turning it off
 * leaves them as they were, so turning it back on restores them.
 */

export const aiChoicesSchema = z.object({
  on: z.boolean(),
  read: z.boolean().nullable(),
  sort: z.boolean(),
  /** When the customer last changed any of it (ms since 1970), so the newest change wins across devices. 0: never. */
  changedAt: z.number().int().min(0),
})
export type AiChoices = z.infer<typeof aiChoicesSchema>

/** A new account: AI on (asking is always an act of its own), the read not answered yet, no automatic sorting. */
export const AI_DEFAULTS: AiChoices = Object.freeze({ on: true, read: null, sort: false, changedAt: 0 })

/** Where the switch was turned, for analytics. */
export type AiModeSource = 'profile' | 'ask' | 'menu'

/**
 * Stored choices, read defensively: anything missing or garbled falls back to
 * its default, which never sends anything the customer didn't say yes to.
 * With nothing stored yet, the per-device choices from before AI mode
 * (`aiRead`/`aiSort` in 'orora.prefs') carry over.
 */
export function parseAiChoices(raw: unknown, legacy?: { aiRead?: unknown; aiSort?: unknown }): AiChoices {
  if (raw === undefined || raw === null) {
    return {
      ...AI_DEFAULTS,
      read: typeof legacy?.aiRead === 'boolean' ? legacy.aiRead : AI_DEFAULTS.read,
      sort: typeof legacy?.aiSort === 'boolean' ? legacy.aiSort : AI_DEFAULTS.sort,
    }
  }
  const whole = aiChoicesSchema.safeParse(raw)
  if (whole.success) return whole.data
  // One bad field shouldn't throw away the others.
  const bag = typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const field = <K extends keyof AiChoices>(key: K): AiChoices[K] => {
    const parsed = aiChoicesSchema.shape[key].safeParse(bag[key])
    return parsed.success ? (parsed.data as AiChoices[K]) : AI_DEFAULTS[key]
  }
  return { on: field('on'), read: field('read'), sort: field('sort'), changedAt: field('changedAt') }
}

export type EffectiveAi = {
  /** The account may have ORORA's AI (the flag): whether to show the switch at all. */
  available: boolean
  /** AI is in use: the flag is on and so is the customer's switch. */
  on: boolean
  /** ORORA's read: null while it's still to be offered. */
  read: boolean | null
  sort: boolean
}

/** What the app should do with the flag and the customer's choices together. Off hides everything, and sends nothing. */
export function effectiveAi(flag: boolean, choices: AiChoices): EffectiveAi {
  const on = flag && choices.on
  return { available: flag, on, read: on ? choices.read : false, sort: on && choices.sort }
}

/**
 * The choices after a change made now. The time only moves forward, so a
 * change always counts as newer than what this device had, even when another
 * device's clock ran ahead.
 */
export function changeAi(current: AiChoices, change: Partial<Omit<AiChoices, 'changedAt'>>, now: number): AiChoices {
  return { ...current, ...change, changedAt: Math.max(Math.floor(now), current.changedAt + 1) }
}

/** Read is the most private when it's off, then unanswered, then on. */
const privateRead = (a: boolean | null, b: boolean | null) => (a === false || b === false ? false : a === null || b === null ? null : true)

/**
 * Two copies of the choices (this device's and the account backup's): the
 * one changed last wins. If both changed at the same moment, the more private
 * answer wins each choice, so off beats on. The same either way round.
 */
export function newerAi(a: AiChoices, b: AiChoices): AiChoices {
  if (a.changedAt !== b.changedAt) return a.changedAt > b.changedAt ? a : b
  return { on: a.on && b.on, read: privateRead(a.read, b.read), sort: a.sort && b.sort, changedAt: a.changedAt }
}

export const sameAi = (a: AiChoices, b: AiChoices) => a.on === b.on && a.read === b.read && a.sort === b.sort && a.changedAt === b.changedAt
