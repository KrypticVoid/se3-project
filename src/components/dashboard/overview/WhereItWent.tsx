import { useState } from 'react'
import { EmptyState } from '~/components/ui/EmptyState'
import { tabPanel } from '~/components/ui/tab-panel'
import { TabList } from '~/components/ui/TabList'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { formatWeekday } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'
import { foldParts, type Part } from './fold-parts'
import { PaneHeading } from './PaneHeading'
import type { PaneProps } from './pane-props'
import { ROOMY } from './roomy'
import { SplitBar } from './SplitBar'

type BreakdownTab = 'categories' | 'merchants' | 'recurring'

export function WhereItWent({ dashboard: d, period, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const named = useMediaQuery(ROOMY) ? 7 : 5
  const merchantsTotal = d.merchants.reduce((sum, row) => sum + row.spent, 0)
  const recurringTotal = d.recurring.payments.reduce((sum, p) => sum + p.amount, 0)

  const parts: Record<BreakdownTab, Part[]> = {
    categories: foldParts(
      d.categories.map((c) => ({ key: c.category, name: CATEGORY_LABELS[c.category], amount: c.spent, category: c.category })),
      d.totals.spent.current,
      named,
    ),
    merchants: foldParts(
      d.merchants.map((row) => ({ key: row.merchant, name: row.merchant, amount: row.spent })),
      merchantsTotal,
      named,
    ),
    recurring: foldParts(
      d.recurring.payments.map((p) => ({ key: p.merchant, name: p.merchant, amount: p.amount })),
      recurringTotal,
      named,
      (p) => {
        const payment = d.recurring.payments.find((x) => x.merchant === p.key)
        return payment ? messages.overview_where_next_payment({ day: formatWeekday(payment.nextDate) }) : ''
      },
    ),
  }
  const empty = {
    categories: messages.overview_where_empty_categories(),
    merchants: messages.overview_where_empty_merchants(),
    recurring: messages.overview_where_empty_recurring(),
  }[tab]
  const label = {
    categories: messages.overview_where_bar_categories(),
    merchants: messages.overview_where_bar_merchants(),
    recurring: messages.overview_where_bar_recurring({ amount: formatMoneyWhole(d.recurring.monthlyTotal) }),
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
            label={messages.overview_where_tabs_label()}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'categories', label: messages.overview_where_tab_categories() },
              { id: 'merchants', label: messages.overview_where_tab_merchants() },
              { id: 'recurring', label: messages.overview_where_tab_recurring() },
            ]}
          />
        }
      >
        {messages.overview_where_title()}
      </PaneHeading>

      <div {...tabPanel('breakdown', tab)} className="mt-3 lg:short:mt-2">
        {parts[tab].length === 0 ? (
          tab === 'categories' ? (
            <EmptyState illustration="receipt" title={messages.overview_where_empty_title()} />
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
