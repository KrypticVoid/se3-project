import { z } from 'zod'

// Each key must match a PostHog flag key (src/server/flags.server.ts decides and enforces).
export const FLAGS = {
  'ask-orora': {
    description:
      'ORORA’s AI: the Ask page (a chat about your spending), ORORA’s read on the overview, and sorting new statement purchases with AI. The flag says whether an account may have it; the customer’s own AI mode switch (src/lib/ai/mode.ts: Profile, the Ask page, the account menu) sits on top and says whether they want it.',
    /** Off by default: every answer costs money on the operator's Anthropic key. */
    default: false,
  },
  'live-bank': {
    description:
      'Where an account’s bank data comes from. Off: the simulated bank, which answers inside the page (src/mocks). On: the live bank, through ORORA’s server at /api/bank/*, which passes each request to the bank API at BANK_API_URL (src/server/bank.server.ts). The demo account always uses the simulated bank.',
    /** Off by default: there is no live bank API yet, and the simulated one is the product's demo. */
    default: false,
  },
} as const satisfies Record<string, { description: string; default: boolean }>

export type FlagKey = keyof typeof FLAGS
export type Flags = Record<FlagKey, boolean>

export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[]

export const isFlagKey = (key: string): key is FlagKey => Object.hasOwn(FLAGS, key)

export const DEFAULT_FLAGS = Object.fromEntries(FLAG_KEYS.map((key) => [key, FLAGS[key].default])) as Flags

/** GET /api/flags. Keys the browser doesn't know (from a newer server) are ignored. */
export const flagsResponseSchema = z.object({ flags: z.record(z.string(), z.boolean()) })
