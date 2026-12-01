import type { ReactNode, Ref } from 'react'
import { Icon } from '~/components/ui/Icon'

type DetailHeadProps = {
  titleId: string
  headingRef?: Ref<HTMLHeadingElement>
  chip: ReactNode
  title: string
  sub: string
  onEdit: () => void
  editLabel: string
}

export function DetailHead({ titleId, headingRef, chip, title, sub, onEdit, editLabel }: DetailHeadProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {chip}
        <div className="min-w-0">
          {/* Focused when a phone opens the detail, so a screen reader starts here. */}
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className="truncate text-[1.0625rem] leading-snug text-ink outline-none">
            {title}
          </h2>
          <p className="truncate text-sm text-foreground-muted">{sub}</p>
        </div>
      </div>
      <button type="button" onClick={onEdit} className="btn btn-ghost -mr-2 min-h-9 shrink-0 px-2.5 text-sm">
        <Icon name="pencil" className="size-4" />
        Edit<span className="sr-only"> {editLabel}</span>
      </button>
    </div>
  )
}
