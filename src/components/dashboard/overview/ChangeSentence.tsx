import { formatPercent } from '~/lib/money'
import type { Dashboard } from '~/lib/spending/insights'

/** "25% more than the same days last month": the words carry the meaning, the colour only echoes it. */
export function ChangeSentence({ dashboard: d }: { dashboard: Dashboard }) {
  const change = d.totals.spent.change
  const className = 'mt-2 text-md text-foreground-secondary lg:short:mt-1.5'
  if (change === null) return <p className={className}>Nothing earlier to compare with yet.</p>
  const against = d.period === 'this-month' ? 'the same days last month' : d.window.previousLabel
  if (Math.abs(change) < 0.005) return <p className={className}>About the same as {against}.</p>
  const up = change > 0
  return (
    <p className={className}>
      <span className={`font-medium ${up ? 'text-danger-text' : 'text-success-text'}`}>
        {formatPercent(Math.abs(change))} {up ? 'more' : 'less'}
      </span>{' '}
      than {against}
    </p>
  )
}
