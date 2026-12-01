import { Icon } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { lastRead } from '~/lib/ai/client'
import { EMPTY_SUGGESTIONS, suggestionsFor } from './suggestions'

export function Welcome({ available, onPick }: { available: boolean | null; onPick: (question: string) => void }) {
  const { dashboard, user, period } = useSpending()
  const empty = dashboard?.empty === true
  const suggestions = !dashboard ? [] : empty ? EMPTY_SUGGESTIONS : suggestionsFor(dashboard, lastRead(user.id, period))
  return (
    // Phones keep to the question, one line and three suggestions, so it fits above the composer.
    <div className="my-auto flex flex-col py-6 animate-settle max-lg:py-4 lg:py-2">
      <span className="flex size-11 items-center justify-center rounded-full bg-accent-bg text-accent-text max-lg:hidden">
        <Icon name="sparkle" className="size-5" />
      </span>
      <h2 className="mt-4 font-display text-[1.625rem] leading-tight font-normal text-ink max-lg:mt-0 max-lg:text-[1.5rem]">
        What would you like to know?
      </h2>
      {available === false ? (
        <p className="mt-2 max-w-md text-md text-foreground-secondary">
          Ask ORORA isn’t switched on for this server yet. It needs an Anthropic API key on the server.
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-lg text-md leading-relaxed text-foreground-secondary max-lg:hidden">
            {empty
              ? 'Once a few transactions are in, ask me anything about them.'
              : 'Ask about your spending, budgets and goals in your own words. Answers come from your own transactions, opened on this device.'}
          </p>
          <p className="mt-1.5 text-md text-foreground-secondary lg:hidden">
            {empty ? 'Add a few transactions, then ask me anything.' : 'Ask about your money in your own words.'}
          </p>
          {suggestions.length > 0 && (
            <>
              <h3 className="pane-title mt-7 max-lg:mt-5">Suggested for you</h3>
              <ul className="mt-1.5 flex flex-col">
                {suggestions.map((s, i) => (
                  <li key={s} className={i >= 3 ? 'max-lg:hidden' : undefined}>
                    <button
                      type="button"
                      onClick={() => onPick(s)}
                      className="group -mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-glass hover:text-ink"
                    >
                      {s}
                      <Icon name="arrow-right" className="size-4 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!empty && (
            <p className="mt-6 max-w-lg text-sm text-foreground-muted max-lg:hidden">
              It can also find purchases, check your subscriptions, and set a budget or a savings goal once you approve it.
            </p>
          )}
        </>
      )}
    </div>
  )
}
