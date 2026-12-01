import { Link } from '@tanstack/react-router'
import { useAskOrora } from '~/hooks/useAskOrora'
import { Icon, type IconName } from '~/components/ui/Icon'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Insight, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'

export type Note = Insight & { followUp?: string }

const INSIGHT_TONE_ICON: Record<InsightTone, { icon: IconName; label: string; className: string }> = {
  warning: { icon: 'alert', label: 'Heads up', className: 'text-warning-text' },
  positive: { icon: 'check', label: 'Good news', className: 'text-success-text' },
  neutral: { icon: 'sparkle', label: 'Insight', className: 'text-accent-text' },
}

export function InsightItem({ insight, period, fromRead }: { insight: Note; period: Period | undefined; fromRead: boolean }) {
  const tone = INSIGHT_TONE_ICON[insight.tone]
  const { enabled: canAsk, ask, preload } = useAskOrora()
  return (
    <div className="flex gap-3">
      <Icon name={tone.icon} className={`mt-0.5 size-4 shrink-0 ${tone.className}`} title={tone.label} />
      <div className="min-w-0">
        <p className="text-md leading-snug font-medium text-ink">{insight.title}</p>
        <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">
          {insight.body}{' '}
          {insight.category && (
            <Link
              to="/dashboard/transactions"
              search={{ period, category: insight.category }}
              className="inline-action font-medium whitespace-nowrap text-accent-text hover:underline"
            >
              See purchases<span className="sr-only"> in {CATEGORY_LABELS[insight.category]}</span>
            </Link>
          )}
          {insight.category && canAsk && (
            <span aria-hidden="true" className="text-foreground-muted">
              {' · '}
            </span>
          )}
          {canAsk && (
            <button
              type="button"
              onClick={() => ask(insight.followUp ?? `Tell me more about this: ${insight.title}`, fromRead ? 'read' : 'insight')}
              onPointerEnter={preload}
              onFocus={preload}
              className="inline-action font-medium whitespace-nowrap text-accent-text hover:underline"
            >
              Ask about this<span className="sr-only">: {insight.title}</span>
            </button>
          )}
        </p>
      </div>
    </div>
  )
}
