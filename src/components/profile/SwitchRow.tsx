import { useId, type ReactNode } from 'react'
import { Switch } from '~/components/ui/Switch'

/** A title, a quieter line and a switch; the whole row is its label, so tapping the words toggles it. */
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
        <span id={`${id}-title`} className="block text-md text-ink">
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
