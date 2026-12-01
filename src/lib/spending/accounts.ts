import type { Account } from './schema'

// How accounts read across the app. ORORA works with no bank at all, so a
// transaction can be filed against no real account, or against one whose bank
// was removed since.

/**
 * The account an entry is filed against when the customer has no account of
 * their own to choose (every bank removed, or only uploaded statements).
 */
export const MANUAL_ACCOUNT_ID = 'acc_manual'
export const MANUAL_ACCOUNT_LABEL = 'Cash or other'
/** An account that's no longer in ORORA: its bank was removed, or it stopped syncing. */
export const REMOVED_ACCOUNT_LABEL = 'Removed account'

/** "ORORA" (how the bank labels its own accounts) reads as "ORORA Bank"; other banks as they are. */
export const bankName = (institution: string) => (institution === 'ORORA' ? 'ORORA Bank' : institution)

/** "Everyday cheque ·· 2411", "Cash or other", or "Removed account". */
export function accountLabel(accountId: string, accounts: Pick<Account, 'id' | 'name' | 'mask'>[]): string {
  if (accountId === MANUAL_ACCOUNT_ID) return MANUAL_ACCOUNT_LABEL
  const account = accounts.find((a) => a.id === accountId)
  return account ? `${account.name} ·· ${account.mask}` : REMOVED_ACCOUNT_LABEL
}
