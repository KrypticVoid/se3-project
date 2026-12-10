import type { Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** What removing a bank means, said the same way wherever it's offered. */
export const removeBankMessage = (bank: string) => messages.banking_remove_bank_confirm({ bank })

/** Debt goals that follow one of these accounts, and so stop updating once it stops syncing. */
export const goalsFollowing = (goals: Goal[], accountIds: readonly string[]) =>
  goals.filter((goal) => goal.kind === 'debt' && goal.accountId !== undefined && accountIds.includes(goal.accountId))
