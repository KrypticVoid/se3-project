import type { ReactNode } from 'react'

/** One Profile section: a quiet heading, with an optional control beside it, and what's under it. */
export function ProfileSection({
  id,
  title,
  action,
  children,
  className = '',
}: {
  id: string
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={id} className={`px-5 py-6 sm:px-7 lg:px-10 lg:py-7 ${className}`}>
      <div className="flex min-h-11 items-center justify-between gap-4">
        {/* Focusable, so a phone opening the section on its own can move focus here. */}
        <h2 id={id} tabIndex={-1} className="font-display text-xl font-normal text-ink outline-none">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}
