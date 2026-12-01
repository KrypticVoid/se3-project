import { Icon } from '~/components/ui/Icon'
import type { SortDir, SortKey } from '~/lib/spending/transaction-filters'

export function SortHeader({
  label,
  column,
  sort,
  dir,
  onSort,
  align = 'left',
  className = '',
}: {
  label: string
  column: SortKey
  sort: SortKey
  dir: SortDir
  onSort: (key: SortKey) => void
  align?: 'left' | 'right'
  className?: string
}) {
  const active = sort === column
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 font-semibold ${align === 'right' ? 'text-right' : ''} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-0.5 rounded-md py-1 hover:text-ink ${active ? 'text-ink' : ''} ${align === 'right' ? 'flex-row-reverse' : ''}`}
      >
        {label}
        <Icon name={active ? (dir === 'asc' ? 'sort-up' : 'sort-down') : 'sort-none'} className="size-3.5" />
      </button>
    </th>
  )
}
