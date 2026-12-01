import { useId, type ReactNode } from 'react'
import { Switch } from '~/components/ui/Switch'

/**
 * One Profile section: a quiet, regular-weight heading (with an optional
 * control beside it, such as the AI mode switch) and what's under it. The
 * heading takes focus when a phone opens the section on its own.
 */
export function Section({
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
        <h2 id={id} tabIndex={-1} className="font-display text-xl font-normal text-ink outline-none">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Shared demo accounts can't be changed: say so where the controls are turned off. */
export function DemoNote() {
  return <p className="mt-2 text-xs text-foreground-muted">This is the shared demo account, so it can’t be changed. Create your own account to try this.</p>
}

/**
 * A choice with a switch: a title, a quieter line under it, and the switch at
 * the end. The whole row is its label, so tapping the words toggles it too.
 */
export function SwitchRow({
  title,
  detail,
  checked,
  onChange,
  size = 'sm',
  className = '',
}: {
  title: string
  detail?: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  size?: 'sm' | 'md'
  className?: string
}) {
  const id = useId()
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-4 py-2 ${className}`}>
      <span className="min-w-0">
        <span id={`${id}-title`} className="block text-[0.9375rem] text-ink">
          {title}
        </span>
        {detail && (
          <span id={`${id}-detail`} className="mt-0.5 block text-sm text-foreground-secondary">
            {detail}
          </span>
        )}
      </span>
      <Switch size={size} checked={checked} onChange={onChange} labelledBy={`${id}-title`} describedBy={detail ? `${id}-detail` : undefined} />
    </label>
  )
}
