import type { User } from './auth'
import type { Flags } from './flags'

// Simulated (in-page) or live (/api/bank/*) bank per account, by flag: docs/adr/0006-simulated-or-live-bank.md.

export type BankSource = 'simulated' | 'live'

/** Built without the simulated bank, all go live; otherwise the demo and signed-out stay simulated. */
export function bankSourceFor(user: Pick<User, 'demo'> | null, flags: Pick<Flags, 'live-bank'>, simulatedBuilt: boolean): BankSource {
  if (!simulatedBuilt) return 'live'
  if (!user || user.demo) return 'simulated'
  return flags['live-bank'] ? 'live' : 'simulated'
}

/** The bank's route on ORORA's server: /api/transactions?from=… → /api/bank/transactions?from=… */
export const liveBankPath = (path: string) => `/api/bank/${path.replace(/^\/api\//, '')}`
