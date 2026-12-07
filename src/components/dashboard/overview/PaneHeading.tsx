import type { ReactNode } from 'react'

/** `hideTitle` keeps the label for screen readers only, where a phone story's tab already names it. */
export function PaneHeading({ id, children, action, hideTitle = false }: { id?: string; children: ReactNode; action?: ReactNode; hideTitle?: boolean }) {
  if (hideTitle && !action) {
    return (
      <h2 id={id} className="sr-only">
        {children}
      </h2>
    )
  }
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className={hideTitle ? 'sr-only' : 'pane-title'}>
        {children}
      </h2>
      {action && <div className="flex shrink-0 items-center gap-3">{action}</div>}
    </div>
  )
}
