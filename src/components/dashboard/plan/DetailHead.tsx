import { ParaglideMessage } from '@inlang/paraglide-js-react'
import type { ReactNode, Ref } from 'react'
import { Icon } from '~/components/ui/Icon'
import type * as messages from '~/paraglide/messages.js'

type DetailHeadProps = {
  titleId: string
  headingRef?: Ref<HTMLHeadingElement>
  chip: ReactNode
  title: string
  sub: string
  onEdit: () => void
  /** "Edit", then the rest for screen readers: " the Groceries budget". */
  editLabel: typeof messages.plan_budget_edit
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
        <ParaglideMessage message={editLabel} inputs={{ name: title }} markup={{ sr: ({ children }) => <span className="sr-only">{children}</span> }} />
      </button>
    </div>
  )
}
