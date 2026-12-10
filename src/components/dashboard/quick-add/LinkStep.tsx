import { useMemo, useState, type KeyboardEvent } from 'react'
import { FieldError } from '~/components/ui/FieldError'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { Icon } from '~/components/ui/Icon'
import { formatSignedMoney } from '~/lib/money'
import { linkCandidates, linkRowDetail, linkStatus, MAX_CANDIDATES, MAX_RESULTS, searchTransactions, statusLine } from '~/lib/spending/goal-links'
import type { DashboardTransaction } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { Chip } from './Chip'
import { ChoiceRow } from './ChoiceRow'
import { goalOf } from './quick-add-flow'
import { Question } from './Question'
import { ANSWERS } from './step-classes'
import type { StepProps } from './step-props'

/** Likely transactions, a search, and "It's not there"; ones already counted can't be picked. */
export function LinkStep({
  draft,
  context,
  errors,
  ids,
  question,
  questionId,
  onPick,
  onNotThere,
}: StepProps & { onPick: (transaction: DashboardTransaction) => void; onNotThere: () => void }) {
  const goal = goalOf(draft, context)
  const [query, setQuery] = useState('')
  const candidates = useMemo(() => (goal ? linkCandidates(context.transactions, goal, context.goals, context.today) : []), [context, goal])
  // One more than is shown, to know whether to say there are more.
  const results = useMemo(() => searchTransactions(context.transactions, query, MAX_RESULTS + 1), [context.transactions, query])
  const searching = query.trim().length > 0
  const picked = draft.linkId ? context.transactions.find((transaction) => transaction.id === draft.linkId) : undefined
  // Coming back to the step: the one picked stays in view.
  const rows = searching
    ? results.slice(0, MAX_RESULTS)
    : picked && !candidates.includes(picked)
      ? [picked, ...candidates].slice(0, MAX_CANDIDATES)
      : candidates
  const notThere = draft.linkAnswered && !draft.linkId
  const searchId = `${ids}-find`

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    // Enter searches (it already did), rather than moving on with nothing chosen.
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) event.preventDefault()
    if (event.key === 'Escape' && query) {
      // Clears the search, not the dialog.
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    }
  }

  return (
    <>
      <Question id={questionId} focus={!picked && !notThere}>
        {question}
      </Question>
      <p className="mt-1.5 text-md text-foreground-secondary">{messages.quick_add_link_intro()}</p>
      <div className={`relative ${ANSWERS}`}>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-foreground-muted" />
        <input
          id={searchId}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          aria-label={messages.quick_add_link_search_label()}
          placeholder={messages.quick_add_link_search_placeholder()}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onSearchKey}
          className="field-input pl-10"
        />
      </div>
      {rows.length > 0 && (
        <>
          <p id={`${ids}-rows`} className="mt-4 text-sm text-foreground-muted">
            {searching ? messages.quick_add_link_matches_heading() : messages.quick_add_link_recent_heading()}
          </p>
          <div role="group" aria-labelledby={`${ids}-rows`} className="mt-2 flex flex-col gap-2">
            {rows.map((transaction) => {
              const status = goal ? linkStatus(transaction, goal, context.goals, context.transactions) : null
              const blocked = status !== null && !status.ok
              return (
                <ChoiceRow
                  key={transaction.id}
                  pressed={draft.linkId === transaction.id}
                  focus={draft.linkId === transaction.id}
                  disabled={blocked && draft.linkId !== transaction.id}
                  onClick={() => onPick(transaction)}
                  chip={<CategoryIcon category={transaction.bankCategory} className="size-10" />}
                  title={transaction.merchant}
                  detail={(status && statusLine(status)) ?? linkRowDetail(transaction, context.accounts, context.today)}
                  trailing={formatSignedMoney(transaction.amount)}
                />
              )
            })}
          </div>
        </>
      )}
      {searching && (rows.length === 0 || results.length > MAX_RESULTS) && (
        <p role="status" className="mt-2.5 text-sm text-foreground-muted">
          {rows.length === 0 ? messages.quick_add_link_no_matches({ query: query.trim() }) : messages.quick_add_link_more_results()}
        </p>
      )}
      <div className="mt-2">
        <ChoiceRow
          pressed={notThere}
          focus={notThere}
          onClick={onNotThere}
          chip={<Chip icon="plus" tint="neutral" />}
          title={messages.quick_add_link_not_there_title()}
          detail={messages.quick_add_link_not_there_detail()}
        />
      </div>
      <FieldError id={`${ids}-link-error`} message={errors.link} alert />
    </>
  )
}
