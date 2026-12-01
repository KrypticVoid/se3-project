import { Select } from '~/components/ui/Select'
import { ROWS_PER_PAGE_OPTIONS, type RowsPerPage } from '~/lib/preferences'

export function RowsPerPageSelect({ value, onChange }: { value: RowsPerPage; onChange: (value: RowsPerPage) => void }) {
  return (
    <div className="flex items-center gap-2 text-sm text-foreground-secondary">
      {/* The control carries the name itself, so screen readers hear it once. */}
      <span aria-hidden="true">Rows per page</span>
      <Select
        aria-label="Rows per page"
        size="sm"
        value={String(value)}
        onChange={(next) => onChange(ROWS_PER_PAGE_OPTIONS.find((n) => String(n) === next) ?? 10)}
        options={ROWS_PER_PAGE_OPTIONS.map((n) => ({ value: String(n), label: String(n) }))}
        className="num min-h-9 w-19 py-1.5 text-sm"
      />
    </div>
  )
}
