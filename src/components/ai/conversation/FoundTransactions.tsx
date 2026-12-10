import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Link } from '@tanstack/react-router'
import { Amount } from '~/components/ui/Amount'
import { Icon } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { formatDay, startOfMonth } from '~/lib/dates'
import { formatMoneyWhole, roundCents } from '~/lib/money'
import type { Category } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'

type Found = {
  count: number
  total: number
  listed: Array<{ date: string; merchant: string; category: string; amount: number }>
}

/** The purchases a search found, so the customer sees them, not just the model's summary of them. */
export function FoundTransactions({ input, output }: { input: unknown; output: unknown }) {
  const { dashboard } = useSpending()
  const found = output as Found | undefined
  if (!found || !Array.isArray(found.listed) || found.count === 0) return null
  const query = (input ?? {}) as { text?: string; category?: Category; direction?: string }
  const shown = found.listed.slice(0, 5)
  const thisMonth = dashboard ? startOfMonth(dashboard.asOf) : ''
  const allThisMonth = found.listed.every((transaction) => transaction.date >= thisMonth)
  const canOpen = Boolean(query.text || query.category)
  return (
    <div className="glass animate-settle px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-foreground-muted">
        <span>
          <ParaglideMessage
            message={messages.ai_found_summary}
            inputs={{ count: found.count, total: formatMoneyWhole(Math.abs(roundCents(found.total * 100))) }}
            markup={{ num: ({ children }) => <span className="num">{children}</span> }}
          />
        </span>
        {canOpen && (
          <Link
            to="/dashboard/transactions"
            search={{ period: allThisMonth ? 'this-month' : '12m', q: query.text, category: query.category }}
            className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
          >
            {messages.ai_found_open()} <Icon name="arrow-right" className="size-3.5" />
          </Link>
        )}
      </div>
      <ul className="mt-1.5 divide-y divide-border-light">
        {shown.map((transaction, i) => (
          <li key={`${transaction.date}-${transaction.merchant}-${i}`} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="num w-14 shrink-0 text-xs text-foreground-muted">{formatDay(transaction.date)}</span>
            <span className="min-w-0 flex-1 truncate text-foreground">{transaction.merchant}</span>
            <Amount cents={roundCents(transaction.amount * 100)} className="shrink-0" />
          </li>
        ))}
      </ul>
      {found.count > shown.length && (
        <p className="pt-1 text-xs text-foreground-muted">
          <ParaglideMessage
            message={messages.ai_found_more}
            inputs={{ count: found.count - shown.length }}
            markup={{ num: ({ children }) => <span className="num">{children}</span> }}
          />
        </p>
      )}
    </div>
  )
}
