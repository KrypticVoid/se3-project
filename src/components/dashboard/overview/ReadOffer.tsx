import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** The offer of ORORA's read. Nothing is sent before a yes. */
export function ReadOffer({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  return (
    <div className="mt-1.5 mb-1 animate-settle rounded-control border border-dashed border-border px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name="sparkle" className="size-4 text-accent-text" />
        {messages.overview_read_offer_title()}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">{messages.overview_read_offer_body()}</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => onAnswer(true)} className="btn btn-primary min-h-8 px-3 text-xs">
          {messages.overview_read_offer_accept()}
        </button>
        <button type="button" onClick={() => onAnswer(false)} className="btn btn-ghost min-h-8 px-3 text-xs">
          {messages.overview_read_offer_decline()}
        </button>
      </div>
    </div>
  )
}
