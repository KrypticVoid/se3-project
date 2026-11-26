import { Icon } from '~/components/ui/Icon'
import { formatPercent } from '~/lib/money'

type DeltaProps = {
  change: number | null
  /** Which direction is good news: spending down, income up, or neither. */
  good: 'up' | 'down' | 'neutral'
  /** What it's compared with, e.g. "vs Aug – Oct". */
  comparedTo?: string
  className?: string
}

/**
 * Signed change against the previous period. Colour says good or bad news,
 * and the arrow and words say the same thing, so colour is never the only cue.
 */
export default function Delta({ change, good, comparedTo, className = '' }: DeltaProps) {
  if (change === null) {
    return <p className={`text-xs text-foreground-muted ${className}`}>No earlier data to compare</p>
  }
  const flat = Math.abs(change) < 0.005
  const up = change > 0
  const tone = flat || good === 'neutral' ? 'neutral' : (up && good === 'up') || (!up && good === 'down') ? 'good' : 'bad'
  const color = { good: 'text-success-text', bad: 'text-danger-text', neutral: 'text-foreground-secondary' }[tone]

  return (
    <p className={`flex flex-wrap items-center gap-x-1.5 text-xs ${className}`}>
      <span className={`inline-flex items-center gap-1 font-semibold ${color}`}>
        {!flat && <Icon name={up ? 'trend-up' : 'trend-down'} className="size-3.5" />}
        {flat ? 'No change' : `${up ? 'Up' : 'Down'} ${formatPercent(Math.abs(change))}`}
      </span>
      {comparedTo && <span className="text-foreground-muted">{comparedTo}</span>}
    </p>
  )
}
