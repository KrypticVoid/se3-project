import type { ReactNode } from 'react'
import { LineKey } from '~/components/charts/LineKey'
import { lineMeta, type LineId, type Slot } from '~/lib/spending/chart-lines'

export function LineChoice({
  id,
  checked,
  limited,
  slot,
  noteId,
  icon,
  onToggle,
}: {
  id: LineId
  checked: boolean
  limited: boolean
  slot: Slot | undefined
  noteId: string
  icon?: ReactNode
  onToggle: () => void
}) {
  const meta = lineMeta(id)
  return (
    <label
      className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-control px-2 py-1.5 hover:bg-surface sm:min-h-8 sm:py-1 ${limited ? 'text-foreground-muted' : ''}`}
    >
      <input
        type="checkbox"
        checked={checked}
        // Still focusable and announced, with the reason in the note below.
        aria-disabled={limited || undefined}
        aria-describedby={limited ? noteId : undefined}
        onChange={() => {
          if (!limited) onToggle()
        }}
        className="size-4 shrink-0 accent-[var(--color-accent)]"
      />
      {icon}
      {/* The hint follows on the same line, so the whole list fits a short laptop without scrolling. */}
      <span className="min-w-0 flex-1 truncate">
        <span className={limited ? '' : 'text-foreground'}>{meta.label}</span>
        {meta.hint && <span className="text-xs text-foreground-muted"> · {meta.hint}</span>}
      </span>
      {checked && slot !== undefined && <LineKey slot={slot} />}
    </label>
  )
}
