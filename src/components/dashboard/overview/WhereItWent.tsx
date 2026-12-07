import { useState } from 'react'
import { EmptyState } from '~/components/ui/EmptyState'
import { tabPanel } from '~/components/ui/tab-panel'
import { TabList } from '~/components/ui/TabList'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { formatWeekday } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { foldParts, type Part } from './fold-parts'
import { PaneHeading } from './PaneHeading'
import type { PaneProps } from './pane-props'
import { ROOMY } from './roomy'
import { SplitBar } from './SplitBar'

type BreakdownTab = 'categories' | 'merchants' | 'recurring'

export function WhereItWent({ dashboard: d, period, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const named = useMediaQuery(ROOMY) ? 7 : 5
  const merchantsTotal = d.merchants.reduce((sum, m) => sum + m.spent, 0)
  const recurringTotal = d.recurring.payments.reduce((sum, p) => sum + p.amount, 0)

  const parts: Record<BreakdownTab, Part[]> = {
    categories: foldParts(
      d.categories.map((c) => ({ key: c.category, name: CATEGORY_LABELS[c.category], amount: c.spent, category: c.category })),
      d.totals.spent.current,
      named,
    ),
    merchants: foldParts(
      d.merchants.map((m) => ({ key: m.merchant, name: m.merchant, amount: m.spent })),
      merchantsTotal,
      named,
    ),
    recurring: foldParts(
      d.recurring.payments.map((p) => ({ key: p.merchant, name: p.merchant, amount: p.amount })),
      recurringTotal,
      named,
      (p) => {
        const payment = d.recurring.payments.find((x) => x.merchant === p.key)
        return payment ? `next ${formatWeekday(payment.nextDate)}` : ''
      },
    ),
  }
  const empty = {
    categories: 'No spending in this period yet.',
    merchants: 'No purchases in this period.',
    recurring: 'No regular debit orders or subscriptions found yet.',
  }[tab]
  const label = {
    categories: 'Spending by category',
    merchants: 'Day-to-day spending by merchant',
    recurring: `Recurring payments, ${formatMoneyWhole(d.recurring.monthlyTotal)} a month`,
  }[tab]

  return (
    <section aria-labelledby="where-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="where-title"
        hideTitle={compact}
        action={
          <TabList
            variant="pill"
            idPrefix="breakdown"
            label="Breakdown"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'categories', label: 'Categories' },
              { id: 'merchants', label: 'Merchants' },
              { id: 'recurring', label: 'Recurring' },
            ]}
          />
        }
      >
        Where it went
      </PaneHeading>

      <div {...tabPanel('breakdown', tab)} className="mt-3 lg:short:mt-2">
        {parts[tab].length === 0 ? (
          tab === 'categories' ? (
            <EmptyState illustration="receipt" title="No spending yet" />
          ) : (
            <p className="py-2 text-sm text-foreground-secondary">{empty}</p>
          )
        ) : (
          <SplitBar parts={parts[tab]} label={label} period={period} wideDetail={tab === 'recurring'} />
        )}
      </div>
    </section>
  )
}
