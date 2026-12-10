import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { CONTEXT_COLOR, SLOT_COLORS } from '~/components/charts/pace-line'
import { Icon } from '~/components/ui/Icon'
import { formatMoneyWhole, formatPercent } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'

// A still example of the overview: the figure, the sentence and the pace line people come back for.

/** Running totals in rands, day by day: all of last month, and this month so far. */
const LAST_MONTH = [
  1800, 2150, 2600, 2900, 3350, 3900, 4300, 4700, 5250, 5900, 6300, 6800, 7400, 7900, 8300, 8800, 9300, 9900, 10300, 10800, 11200, 11700, 12300, 12800,
  15600, 16900, 17600, 18200, 18900, 19400, 19800,
]
const THIS_MONTH = [1650, 1900, 2300, 2550, 2950, 3400, 3800, 4300, 4900, 5240]

const WIDTH = 300
const HEIGHT = 84
const TOP = 6
const PEAK = Math.max(...LAST_MONTH)

const point = (rands: number, day: number) => `${((day / (LAST_MONTH.length - 1)) * WIDTH).toFixed(1)} ${(HEIGHT - (rands / PEAK) * (HEIGHT - TOP)).toFixed(1)}`
const pathOf = (totals: number[]) => totals.map((rands, day) => `${day ? 'L' : 'M'}${point(rands, day)}`).join('')

const spent = THIS_MONTH.at(-1) ?? 0
const sameDaysLast = LAST_MONTH[THIS_MONTH.length - 1] ?? spent
const lastDay = THIS_MONTH.length - 1

/** Sample figures only, labelled as such: no account is behind them. */
export function LandingGlimpse({ className = '' }: { className?: string }) {
  const thisMonth = pathOf(THIS_MONTH)
  const [endX = '0', endY = '0'] = point(spent, lastDay).split(' ')
  return (
    <figure aria-label={messages.landing_glimpse_label()} className={`glass p-5 shadow-[var(--shadow-card)] ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-foreground-secondary">{messages.overview_glance_spent_label()}</span>
        <span className="rounded-full bg-accent-bg px-2 py-0.5 text-[11px] font-medium text-accent-text">{messages.landing_glimpse_example()}</span>
      </div>
      <p className="num mt-1 font-display text-4xl leading-none text-ink">{formatMoneyWhole(spent * 100)}</p>
      <p className="mt-2 text-sm text-foreground-secondary">
        <ParaglideMessage
          message={messages.overview_change_down_same_days}
          inputs={{ percent: formatPercent((sameDaysLast - spent) / sameDaysLast) }}
          markup={{ change: ({ children }) => <span className="font-medium text-success-text">{children}</span> }}
        />
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mt-4 block h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="landing-glimpse-wash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: SLOT_COLORS[0], stopOpacity: 0.16 }} />
            <stop offset="100%" style={{ stopColor: SLOT_COLORS[0], stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        <line x1="0" x2={WIDTH} y1={HEIGHT} y2={HEIGHT} stroke="var(--color-chart-axis)" strokeWidth={1} />
        <path d={pathOf(LAST_MONTH)} fill="none" stroke={CONTEXT_COLOR} strokeWidth={2} strokeDasharray="0.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={`${thisMonth}L${endX} ${HEIGHT}L0 ${HEIGHT}Z`} fill="url(#landing-glimpse-wash)" />
        <path d={thisMonth} fill="none" stroke={SLOT_COLORS[0]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={endX} cy={endY} r={3.5} fill={SLOT_COLORS[0]} stroke="var(--color-card)" strokeWidth={2} />
      </svg>
      <div className="mt-4 flex gap-2.5 border-t border-border-light pt-3.5 short:hidden">
        <Icon name="alert" className="mt-0.5 size-4 shrink-0 text-warning-text" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{messages.overview_note_price_title({ merchant: 'Netflix', amount: formatMoneyWhole(19900) })}</p>
          <p className="mt-0.5 text-sm text-foreground-secondary">
            {messages.overview_note_price_body({ previous: formatMoneyWhole(17900), yearly: formatMoneyWhole(24000) })}
          </p>
        </div>
      </div>
    </figure>
  )
}
