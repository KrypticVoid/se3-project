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

export function WhereItWent({ dashboard, period, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [tab, setTab] = useState<BreakdownTab>('categories')
  const named = useMediaQuery(ROOMY) ? 7 : 5
  const merchantsTotal = dashboard.merchants.reduce((sum, row) => sum + row.spent, 0)
  const recurringTotal = dashboard.recurring.payments.reduce((sum, payment) => sum + payment.amount, 0)

  const parts: Record<BreakdownTab, Part[]> = {
    categories: foldParts(
      dashboard.categories.map((categoryRow) => ({ key: categoryRow.category, name: CATEGORY_LABELS[categoryRow.category], amount: categoryRow.spent, category: categoryRow.category })),
      dashboard.totals.spent.current,
      named,
    ),
    merchants: foldParts(
      dashboard.merchants.map((row) => ({ key: row.merchant, name: row.merchant, amount: row.spent })),
      merchantsTotal,
      named,
    ),
    recurring: foldParts(
      dashboard.recurring.payments.map((payment) => ({ key: payment.merchant, name: payment.merchant, amount: payment.amount })),
      recurringTotal,
      named,
      (part) => {
        const payment = dashboard.recurring.payments.find((candidate) => candidate.merchant === part.key)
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
    recurring: messages.overview_where_bar_recurring({ amount: formatMoneyWhole(dashboard.recurring.monthlyTotal) }),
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
