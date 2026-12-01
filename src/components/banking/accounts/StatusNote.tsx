import { Icon } from '~/components/ui/Icon'

export type StatusTone = 'warn' | 'bad' | 'neutral'

const STATUS_TONE_TEXT: Record<StatusTone, string> = { warn: 'text-warning-text', bad: 'text-danger-text', neutral: 'text-foreground-secondary' }

/** Only states that need the customer's attention get a word; a connected bank needs none. */
export function StatusNote({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs ${STATUS_TONE_TEXT[tone]}`}>
      <Icon name={tone === 'neutral' ? 'info' : 'alert'} className="size-3.5" />
      {label}
    </span>
  )
}
