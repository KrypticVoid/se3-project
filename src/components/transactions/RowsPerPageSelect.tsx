import { Select } from '~/components/ui/Select'
import { ROWS_PER_PAGE_OPTIONS, type RowsPerPage } from '~/lib/preferences'
import * as messages from '~/paraglide/messages.js'

export function RowsPerPageSelect({ value, onChange }: { value: RowsPerPage; onChange: (value: RowsPerPage) => void }) {
  return (
    <div className="flex items-center gap-2 text-sm text-foreground-secondary">
      {/* The control carries the name itself, so screen readers hear it once. */}
      <span aria-hidden="true">{messages.transactions_rows_per_page_label()}</span>
      <Select
        aria-label={messages.transactions_rows_per_page_label()}
        size="sm"
        value={String(value)}
        onChange={(next) => onChange(ROWS_PER_PAGE_OPTIONS.find((option) => String(option) === next) ?? 10)}
        options={ROWS_PER_PAGE_OPTIONS.map((option) => ({ value: String(option), label: String(option) }))}
        className="num min-h-9 w-19 py-1.5 text-sm"
      />
    </div>
  )
}
