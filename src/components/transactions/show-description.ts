import type { DashboardTransaction } from '~/lib/spending/insights'

/** Not empty, not the merchant again, and not the "Added by you" that older entries stored. */
export const showDescription = (transaction: Pick<DashboardTransaction, 'description' | 'source' | 'merchant'>) =>
  Boolean(transaction.description) &&
  transaction.description.trim().toLowerCase() !== transaction.merchant.trim().toLowerCase() &&
  !(transaction.source === 'manual' && /^added by you$/i.test(transaction.description))
