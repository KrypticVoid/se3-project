import { Icon } from '~/components/ui/Icon'

/** The offer of ORORA's read. Nothing is sent before a yes. */
export function ReadOffer({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <div className="mt-1.5 mb-1 animate-settle rounded-control border border-dashed border-border px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name="sparkle" className="size-4 text-accent-text" />
        Want ORORA’s read of this?
      </p>
      <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
        Claude, from Anthropic, sums up what matters in the period you’re looking at and suggests what to do next. It’s sent this
        period’s totals, categories, top merchants, budgets and goals; ORORA keeps no copy. You can turn it off in Profile.
      </p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => onAnswer(true)} className="btn btn-primary min-h-8 px-3 text-xs">
          Turn on
        </button>
        <button type="button" onClick={() => onAnswer(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
          Not now
        </button>
      </div>
    </div>
  )
}
