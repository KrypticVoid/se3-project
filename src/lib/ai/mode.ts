import { z } from 'zod'

// The customer's own switch, on top of the ask-orora flag. Turning it off leaves `read` and `sort`
// as they were, so turning it back on restores them.

export const aiChoicesSchema = z.object({
  on: z.boolean(),
  read: z.boolean().nullable(),
  sort: z.boolean(),
  /** Ms since 1970 (0: never), so the newest change wins across devices. */
  changedAt: z.number().int().min(0),
})
export type AiChoices = z.infer<typeof aiChoicesSchema>

/** AI on (asking is always an act of its own), the read unanswered, no automatic sorting. */
export const AI_DEFAULTS: AiChoices = Object.freeze({ on: true, read: null, sort: false, changedAt: 0 })

/** Where the switch was turned, for analytics. */
export type AiModeSource = 'profile' | 'ask' | 'menu'

/** Garbled fields fall back to defaults; with nothing stored, the old per-device prefs carry over. */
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
  /** The flag: whether to show the switch at all. */
  available: boolean
  /** AI is in use: the flag is on and so is the customer's switch. */
  on: boolean
  /** ORORA's read: null while it's still to be offered. */
  read: boolean | null
  sort: boolean
}

/** Off hides everything and sends nothing. */
export function effectiveAi(flag: boolean, choices: AiChoices): EffectiveAi {
  const on = flag && choices.on
  return { available: flag, on, read: on ? choices.read : false, sort: on && choices.sort }
}

/** changedAt only moves forward, so a change always beats what this device had, whatever the clocks. */
export function changeAi(current: AiChoices, change: Partial<Omit<AiChoices, 'changedAt'>>, now: number): AiChoices {
  return { ...current, ...change, changedAt: Math.max(Math.floor(now), current.changedAt + 1) }
}

/** Read is the most private when it's off, then unanswered, then on. */
const privateRead = (a: boolean | null, b: boolean | null) => (a === false || b === false ? false : a === null || b === null ? null : true)

/** The copy changed last wins; on a tie the more private answer wins each choice, so off beats on. */
export function newerAi(a: AiChoices, b: AiChoices): AiChoices {
  if (a.changedAt !== b.changedAt) return a.changedAt > b.changedAt ? a : b
  return { on: a.on && b.on, read: privateRead(a.read, b.read), sort: a.sort && b.sort, changedAt: a.changedAt }
}

export const sameAi = (a: AiChoices, b: AiChoices) => a.on === b.on && a.read === b.read && a.sort === b.sort && a.changedAt === b.changedAt
