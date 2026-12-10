import { useDashboard } from '~/hooks/useDashboard'
import { MANUAL_ACCOUNT_ID, MANUAL_ACCOUNT_LABEL } from '~/lib/spending/accounts'
import { CATEGORIES, CATEGORY_LABELS, type Category } from '~/lib/spending/categories'
import { FLOW_LABELS, FLOWS, SOURCE_LABELS, SOURCES, sourceOf, type Flow, type Source } from '~/lib/spending/transaction-filters'
import * as messages from '~/paraglide/messages.js'
import { FilterSelect } from './FilterSelect'

export type FilterValues = { category?: Category; flow?: Flow; account?: string; source?: Source }

/** Account and source show only when there's a choice, or an active filter to clear. */
export function FilterControls({ category, flow, account, source, onChange }: FilterValues & { onChange: (patch: FilterValues) => void }) {
  const dashboard = useDashboard()
  const accountOptions = [
    ...dashboard.accounts.map((item) => ({ value: item.id, label: `${item.name} ·· ${item.mask}` })),
    ...(dashboard.transactions.some((transaction) => transaction.accountId === MANUAL_ACCOUNT_ID) ? [{ value: MANUAL_ACCOUNT_ID, label: MANUAL_ACCOUNT_LABEL() }] : []),
  ]
  const sources = SOURCES.filter((item) => dashboard.transactions.some((transaction) => sourceOf(transaction) === item))
  return (
    <>
      <FilterSelect
        label={messages.transactions_filter_category_label()}
        width="lg:w-40 xl:w-44"
        value={category ?? ''}
        onChange={(next) => onChange({ category: next || undefined })}
        options={[{ value: '', label: messages.transactions_filter_category_all() }, ...CATEGORIES.map((item) => ({ value: item, label: CATEGORY_LABELS[item] }))]}
      />
      <FilterSelect
        label={messages.transactions_filter_type_label()}
        width="lg:w-40"
        value={flow ?? ''}
        onChange={(next) => onChange({ flow: next || undefined })}
        options={[{ value: '', label: messages.transactions_filter_type_all() }, ...FLOWS.map((item) => ({ value: item, label: FLOW_LABELS[item]() }))]}
      />
      {(accountOptions.length > 1 || account) && (
        <FilterSelect
          label={messages.transactions_filter_account_label()}
          width="lg:w-44 xl:w-52"
          value={account ?? ''}
          onChange={(next) => onChange({ account: next || undefined })}
          options={[{ value: '', label: messages.transactions_filter_account_all() }, ...accountOptions]}
        />
      )}
      {(sources.length > 1 || source) && (
        <FilterSelect
          label={messages.transactions_filter_source_label()}
          width="lg:w-40"
          value={source ?? ''}
          onChange={(next) => onChange({ source: next || undefined })}
          options={[{ value: '', label: messages.transactions_filter_source_all() }, ...SOURCES.map((item) => ({ value: item, label: SOURCE_LABELS[item]() }))]}
        />
      )}
    </>
  )
}
