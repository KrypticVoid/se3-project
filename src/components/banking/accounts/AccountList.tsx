import { formatCount, formatMoney } from '~/lib/money'
import type { Account, HiddenTransaction } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

const KIND_LABELS = { cheque: messages.banking_account_kind_cheque_short, credit: messages.banking_account_kind_credit, savings: messages.banking_account_kind_savings }

export function AccountList({
  accounts,
  hidden,
  onBringBack,
}: {
  accounts: Account[]
  hidden: HiddenTransaction[]
  onBringBack: (ids: string[]) => Promise<void>
}) {
  if (!accounts.length) return null
  return (
    <ul className="mt-3 ml-[3.25rem] flex flex-col gap-2">
      {accounts.map((account) => {
        const removed = hidden.filter((entry) => entry.accountId === account.id)
        const kind = KIND_LABELS[account.kind]()
        return (
          <li key={account.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {/* Phones put the account type and number under the name instead of cutting both off. */}
              <span className="min-w-0 text-foreground sm:truncate">
                <span className="block truncate sm:inline">{account.name}</span>{' '}
                <span className="block truncate text-xs text-foreground-muted sm:inline sm:text-sm">
                  <span className="hidden sm:inline">· </span>
                  {account.name.toLowerCase().includes(kind.toLowerCase()) ? '' : `${kind} `}·· {account.mask}
                </span>
              </span>
              {account.balance !== null && (
                // A balance, so to the cent like the bank shows it.
                <span className={`num shrink-0 ${account.balance < 0 ? 'text-danger-text' : 'text-ink'}`}>{formatMoney(account.balance)}</span>
              )}
            </div>
            {removed.length > 0 && (
              <p className="text-xs text-foreground-muted">
                {messages.banking_account_removed_count({ count: formatCount(removed.length) })} ·{' '}
                <button
                  type="button"
                  onClick={() => void onBringBack(removed.map((entry) => entry.id))}
                  className="inline-action text-accent-text underline-offset-2 hover:underline"
                  aria-label={messages.banking_bring_back_label({ count: removed.length, shown: formatCount(removed.length), account: account.name })}
                >
                  {messages.banking_bring_back_button()}
                </button>
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
