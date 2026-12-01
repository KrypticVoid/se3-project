import type { ReadView } from '~/hooks/useAiRead'
import { Icon } from '~/components/ui/Icon'

/** Beside "Worth knowing": the offer of ORORA's read, how it's getting on, or the number of notes. */
export function ReadStatus({
  view,
  onRetry,
  count,
  offerOpen,
  onOffer,
}: {
  view: ReadView
  onRetry: () => void
  count: number
  offerOpen: boolean
  onOffer: () => void
}) {
  if (view.mode === 'offer') {
    return (
      <button
        type="button"
        onClick={onOffer}
        aria-expanded={offerOpen}
        className="inline-action flex items-center gap-1 rounded-full text-xs font-medium text-accent-text hover:underline"
      >
        <Icon name="sparkle" className="size-3.5" />
        Get ORORA’s read
      </button>
    )
  }
  if (view.mode === 'ready') {
    return (
      <span className="flex items-center gap-1 text-xs text-foreground-muted" title="Written by Claude, from Anthropic, from this period’s summary">
        <Icon name="sparkle" className="size-3.5 text-accent-text" />
        ORORA’s read
      </span>
    )
  }
  if (view.mode === 'loading') {
    return (
      <span role="status" className="flex items-center gap-1 text-xs text-foreground-muted">
        <Icon name="sparkle" className="size-3.5 animate-pulse text-accent-text" />
        Reading this period…
      </span>
    )
  }
  if (view.mode === 'error') {
    return (
      <button type="button" onClick={onRetry} className="inline-action flex items-center gap-1 text-xs text-foreground-muted hover:text-ink" title={view.message}>
        <Icon name="refresh" className="size-3.5" />
        ORORA’s read didn’t arrive · <span className="font-medium text-accent-text">Try again</span>
      </button>
    )
  }
  return count > 1 ? <span className="num text-xs text-foreground-muted">{count} notes</span> : null
}
