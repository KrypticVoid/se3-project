import type { User } from './auth'
import type { Flags } from './flags'

// Where an account's bank data comes from. The simulated bank (src/mocks) answers inside the page and is
// the product's demo; the live bank is ORORA's server at /api/bank/*, which passes each request on to a
// real bank API (src/server/bank.server.ts). The `live-bank` feature flag switches between them, per
// account, with no new build: see docs/adr/0006-simulated-or-live-bank.md.

export type BankSource = 'simulated' | 'live'

/**
 * `simulatedBuilt` is false in a build made with VITE_MOCK_BANK=false, which leaves the simulated bank
 * out of the bundle: then every account uses the live one. Otherwise the demo account (whose history only
 * the simulated bank has) and anyone signed out stay simulated, and the flag decides for everyone else.
 */
export function bankSourceFor(user: Pick<User, 'demo'> | null, flags: Pick<Flags, 'live-bank'>, simulatedBuilt: boolean): BankSource {
  if (!simulatedBuilt) return 'live'
  if (!user || user.demo) return 'simulated'
  return flags['live-bank'] ? 'live' : 'simulated'
}

/** The bank's route on ORORA's server: /api/transactions?from=… → /api/bank/transactions?from=… */
export const liveBankPath = (path: string) => `/api/bank/${path.replace(/^\/api\//, '')}`
