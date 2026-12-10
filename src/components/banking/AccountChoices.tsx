import { useId, type ReactNode } from 'react'
import { formatMoney } from '~/lib/money'
import type { Account } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

const KIND_LABELS = { cheque: messages.banking_account_kind_cheque, credit: messages.banking_account_kind_credit, savings: messages.banking_account_kind_savings }

/** A bank's accounts as checkboxes: which ones ORORA syncs. */
export function AccountChoices({
  accounts,
  selected,
  onChange,
  children,
  error,
}: {
  accounts: Account[]
  selected: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  /** The legend: what the customer is choosing. */
  children: ReactNode
  /** What to fix (no account chosen), read out with the list. */
  error?: string
}) {
  const errorId = useId()
  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm text-foreground-secondary">{children}</legend>
      <ul className="mt-3 flex flex-col gap-2">
        {accounts.map((account) => (
          <li key={account.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-control border border-border-light p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-bg">
              <input
                type="checkbox"
                checked={selected.has(account.id)}
                onChange={(event) => {
                  const next = new Set(selected)
                  if (event.target.checked) next.add(account.id)
                  else next.delete(account.id)
                  onChange(next)
                }}
                className="size-4 accent-[var(--color-accent)]"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-ink">{account.name}</span>
                <span className="block text-xs text-foreground-muted">
                  {KIND_LABELS[account.kind]()} ·· {account.mask}
                </span>
              </span>
              {account.balance !== null && <span className="num text-sm text-ink">{formatMoney(account.balance)}</span>}
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm font-medium text-danger-text">
          {error}
        </p>
      )}
    </fieldset>
  )
}
