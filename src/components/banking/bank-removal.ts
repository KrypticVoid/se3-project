import type { Goal } from '~/lib/spending/schema'

/** What removing a bank means, said the same way wherever it's offered. */
export const removeBankMessage = (bank: string) =>
  `Remove ${bank}? Its transactions leave ORORA. Anything you added or imported stays. You can connect it again any time.`

/** Debt goals that follow one of these accounts, and so stop updating once it stops syncing. */
export const goalsFollowing = (goals: Goal[], accountIds: readonly string[]) =>
  goals.filter((g) => g.kind === 'debt' && g.accountId !== undefined && accountIds.includes(g.accountId))
