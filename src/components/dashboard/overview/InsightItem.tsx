import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { Link } from '@tanstack/react-router'
import { useAskOrora } from '~/hooks/useAskOrora'
import { Icon, type IconName } from '~/components/ui/Icon'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Insight, InsightTone } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

export type Note = Insight & { followUp?: string }

const INSIGHT_TONE_ICON: Record<InsightTone, { icon: IconName; label: () => string; className: string }> = {
  warning: { icon: 'alert', label: messages.overview_note_tone_warning, className: 'text-warning-text' },
  positive: { icon: 'check', label: messages.overview_note_tone_positive, className: 'text-success-text' },
  neutral: { icon: 'sparkle', label: messages.overview_note_tone_neutral, className: 'text-accent-text' },
}

export function InsightItem({ insight, period, fromRead }: { insight: Note; period: Period | undefined; fromRead: boolean }) {
  const tone = INSIGHT_TONE_ICON[insight.tone]
  const { enabled: canAsk, ask, preload } = useAskOrora()
  return (
    <div className="flex gap-3">
      <Icon name={tone.icon} className={`mt-0.5 size-4 shrink-0 ${tone.className}`} title={tone.label()} />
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
              <ParaglideMessage
                message={messages.overview_note_see_purchases}
                inputs={{ category: CATEGORY_LABELS[insight.category] }}
                markup={{ sr: ({ children }) => <span className="sr-only">{children}</span> }}
              />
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
              onClick={() => ask(insight.followUp ?? messages.overview_note_ask_question({ title: insight.title }), fromRead ? 'read' : 'insight')}
              onPointerEnter={preload}
              onFocus={preload}
              className="inline-action font-medium whitespace-nowrap text-accent-text hover:underline"
            >
              <ParaglideMessage
                message={messages.overview_note_ask}
                inputs={{ title: insight.title }}
                markup={{ sr: ({ children }) => <span className="sr-only">{children}</span> }}
              />
            </button>
          )}
        </p>
      </div>
    </div>
  )
}
