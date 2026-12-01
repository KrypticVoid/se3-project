import type { DashboardTransaction } from '~/lib/spending/insights'

/** Not empty, not the merchant again, and not the "Added by you" that older entries stored. */
export const showDescription = (t: Pick<DashboardTransaction, 'description' | 'source' | 'merchant'>) =>
  Boolean(t.description) &&
  t.description.trim().toLowerCase() !== t.merchant.trim().toLowerCase() &&
  !(t.source === 'manual' && /^added by you$/i.test(t.description))
