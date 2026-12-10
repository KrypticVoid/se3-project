import * as messages from '~/paraglide/messages.js'
import type { Account } from './schema'

/** Where entries are filed when there's no real account to choose (no bank, or only statements). */
export const MANUAL_ACCOUNT_ID = 'acc_manual'
export const MANUAL_ACCOUNT_LABEL = messages.banking_account_manual_label
export const REMOVED_ACCOUNT_LABEL = messages.banking_account_removed_label

/** The bank labels its own accounts "ORORA"; that reads as "ORORA Bank". */
export const bankName = (institution: string) => (institution === 'ORORA' ? 'ORORA Bank' : institution)

export function accountLabel(accountId: string, accounts: Pick<Account, 'id' | 'name' | 'mask'>[]): string {
  if (accountId === MANUAL_ACCOUNT_ID) return MANUAL_ACCOUNT_LABEL()
  const account = accounts.find((candidate) => candidate.id === accountId)
  return account ? `${account.name} ·· ${account.mask}` : REMOVED_ACCOUNT_LABEL()
}
