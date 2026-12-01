import { z } from 'zod'

/*
 * Feature flags: switch a feature on or off, for everyone or for some
 * accounts, without changing code. The server decides, with OpenFeature and
 * PostHog (src/server/flags.server.ts), and enforces the answer; the browser
 * asks /api/flags for its account's answers and hides what's off.
 *
 * To add one: name it here with its default, create a flag with the same key
 * in PostHog, then check it where the feature starts (useFlag in the browser,
 * flagOn on the server).
 */

export const FLAGS = {
  'ask-orora': {
    description:
      'ORORA’s AI: the Ask page (a chat about your spending), ORORA’s read on the overview, and sorting new statement purchases with AI. The flag says whether an account may have it; the customer’s own AI mode switch (src/lib/ai/mode.ts: Profile, the Ask page, the account menu) sits on top and says whether they want it.',
    /** Off unless switched on: every answer costs money on the operator's Anthropic key. */
    default: false,
  },
} as const satisfies Record<string, { description: string; default: boolean }>

export type FlagKey = keyof typeof FLAGS
export type Flags = Record<FlagKey, boolean>

export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[]

export const isFlagKey = (key: string): key is FlagKey => Object.hasOwn(FLAGS, key)

/** Every flag at its default: what the browser assumes until it hears back. */
export const DEFAULT_FLAGS = Object.fromEntries(FLAG_KEYS.map((key) => [key, FLAGS[key].default])) as Flags

/** GET /api/flags. Flags the browser doesn't know (a newer server) are ignored. */
export const flagsResponseSchema = z.object({ flags: z.record(z.string(), z.boolean()) })
