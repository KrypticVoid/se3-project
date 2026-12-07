import { transactionsWord } from '~/components/transactions/transactions-word'
import { formatCount, formatMoney } from '~/lib/money'
import type { Account, HiddenTransaction } from '~/lib/spending/schema'

const KIND_LABELS = { cheque: 'Everyday', credit: 'Credit card', savings: 'Savings' } as const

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
      {accounts.map((a) => {
        const removed = hidden.filter((h) => h.accountId === a.id)
        return (
          <li key={a.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {/* Phones put the account type and number under the name instead of cutting both off. */}
              <span className="min-w-0 text-foreground sm:truncate">
                <span className="block truncate sm:inline">{a.name}</span>{' '}
                <span className="block truncate text-xs text-foreground-muted sm:inline sm:text-sm">
                  <span className="hidden sm:inline">· </span>
                  {a.name.toLowerCase().includes(KIND_LABELS[a.kind].toLowerCase()) ? '' : `${KIND_LABELS[a.kind]} `}·· {a.mask}
                </span>
              </span>
              {a.balance !== null && (
                // A balance, so to the cent like the bank shows it.
                <span className={`num shrink-0 ${a.balance < 0 ? 'text-danger-text' : 'text-ink'}`}>{formatMoney(a.balance)}</span>
              )}
            </div>
            {removed.length > 0 && (
              <p className="text-xs text-foreground-muted">
                {formatCount(removed.length)} removed ·{' '}
                <button
                  type="button"
                  onClick={() => void onBringBack(removed.map((h) => h.id))}
                  className="inline-action text-accent-text underline-offset-2 hover:underline"
                  aria-label={`Bring back ${transactionsWord(removed.length)} removed from ${a.name}`}
                >
                  Bring back
                </button>
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
