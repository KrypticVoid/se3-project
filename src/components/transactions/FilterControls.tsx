import { useDashboard } from '~/hooks/useDashboard'
import { MANUAL_ACCOUNT_ID, MANUAL_ACCOUNT_LABEL } from '~/lib/spending/accounts'
import { CATEGORIES, CATEGORY_LABELS, type Category } from '~/lib/spending/categories'
import { FLOW_LABELS, FLOWS, SOURCE_LABELS, SOURCES, sourceOf, type Flow, type Source } from '~/lib/spending/transaction-filters'
import * as messages from '~/paraglide/messages.js'
import { FilterSelect } from './FilterSelect'

export type FilterValues = { category?: Category; flow?: Flow; account?: string; source?: Source }

/** Account and source show only when there's a choice, or an active filter to clear. */
export function FilterControls({ category, flow, account, source, onChange }: FilterValues & { onChange: (patch: FilterValues) => void }) {
  const d = useDashboard()
  const accountOptions = [
    ...d.accounts.map((a) => ({ value: a.id, label: `${a.name} ·· ${a.mask}` })),
    ...(d.transactions.some((t) => t.accountId === MANUAL_ACCOUNT_ID) ? [{ value: MANUAL_ACCOUNT_ID, label: MANUAL_ACCOUNT_LABEL() }] : []),
  ]
  const sources = SOURCES.filter((s) => d.transactions.some((t) => sourceOf(t) === s))
  return (
    <>
      <FilterSelect
        label={messages.transactions_filter_category_label()}
        width="lg:w-40 xl:w-44"
        value={category ?? ''}
        onChange={(v) => onChange({ category: v || undefined })}
        options={[{ value: '', label: messages.transactions_filter_category_all() }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))]}
      />
      <FilterSelect
        label={messages.transactions_filter_type_label()}
        width="lg:w-40"
        value={flow ?? ''}
        onChange={(v) => onChange({ flow: v || undefined })}
        options={[{ value: '', label: messages.transactions_filter_type_all() }, ...FLOWS.map((f) => ({ value: f, label: FLOW_LABELS[f]() }))]}
      />
      {(accountOptions.length > 1 || account) && (
        <FilterSelect
          label={messages.transactions_filter_account_label()}
          width="lg:w-44 xl:w-52"
          value={account ?? ''}
          onChange={(v) => onChange({ account: v || undefined })}
          options={[{ value: '', label: messages.transactions_filter_account_all() }, ...accountOptions]}
        />
      )}
      {(sources.length > 1 || source) && (
        <FilterSelect
          label={messages.transactions_filter_source_label()}
          width="lg:w-40"
          value={source ?? ''}
          onChange={(v) => onChange({ source: v || undefined })}
          options={[{ value: '', label: messages.transactions_filter_source_all() }, ...SOURCES.map((s) => ({ value: s, label: SOURCE_LABELS[s]() }))]}
        />
      )}
    </>
  )
}
