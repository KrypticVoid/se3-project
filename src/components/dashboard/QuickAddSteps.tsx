import { Fragment, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CategoryIcon, Icon, type IconName } from '~/components/ui/Icon'
import Illustration from '~/components/ui/Illustration'
import { MONEY_TYPING_NOTE, MoneyInput } from '~/components/ui/MoneyInput'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { addDays, formatDay } from '~/lib/dates'
import { formatMoney, formatMoneyWhole, formatSignedMoney } from '~/lib/money'
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS, SPENDING_CATEGORIES, type CategoryTint, type SpendingCategory } from '~/lib/spending/categories'
import { matchMerchants, type MerchantHint } from '~/lib/spending/classify'
import { linkCandidates, linkRowDetail, linkStatus, MAX_CANDIDATES, MAX_RESULTS, searchTransactions, statusLine } from '~/lib/spending/goal-links'
import type { Dashboard, DashboardTransaction, GoalRow } from '~/lib/spending/insights'
import type { Direction, QuickAddKind } from './quick-add-context'
import {
  accountLabel,
  buildLink,
  buildTransaction,
  categoryFor,
  DIRECTION_LABELS,
  effectsOf,
  goalOf,
  goalsFor,
  linkEffects,
  MANUAL_ACCOUNT_LABEL,
  MAX_MERCHANT,
  MAX_NOTE,
  noEffectLine,
  pickFromHistory,
  QUICK_ADD_KINDS,
  reviewParts,
  typeMerchant,
  type Effect,
  type FieldErrors,
  type FlowContext,
  type QuickAddDraft,
  type StepId,
} from './quick-add-flow'

// The questions of the add flow (QuickAdd.tsx), one component per step. Each
// renders a single question as its visible label, in large regular type, and
// marks the control that should take focus when the step opens with
// `data-step-focus` (the flow focuses it inside the tap, so a phone keyboard
// stays up between steps). Every choice is the same calm row: a pastel chip
// with its icon, a name, and one quiet line.

/** Marks a step's first control: the flow focuses it on arrival, and the dialog on open. */
const FOCUS_HERE = { 'data-step-focus': '', 'data-autofocus': '' }
const focusHere = (yes: boolean) => (yes ? FOCUS_HERE : {})

export type StepProps = {
  draft: QuickAddDraft
  ctx: FlowContext
  errors: FieldErrors
  /** Change answers (also clears the errors of the fields touched). */
  update: (patch: Partial<QuickAddDraft>) => void
  /** Prefix for element ids. */
  ids: string
  question: string
  questionId: string
}

const QUESTION = 'block font-display text-[1.5rem] leading-snug font-normal text-balance text-ink sm:text-[1.625rem]'
/** The gap between a question and its answers, the same on every step. */
const ANSWERS = 'mt-5 sm:mt-6'
/** Small labels inside a step (Date, Note): quiet, never bold. */
const LABEL = 'text-sm text-foreground-secondary'

/**
 * The step's question: the visible label of its one field, or the name of its
 * group of choices. `focus` makes the question itself take focus on arrival,
 * for choice steps with nothing chosen yet: a focus ring on the first option
 * would look like an answer already given.
 */
function Question({ id, htmlFor, focus = false, children }: { id: string; htmlFor?: string; focus?: boolean; children: ReactNode }) {
  return htmlFor ? (
    <label id={id} htmlFor={htmlFor} className={QUESTION}>
      {children}
    </label>
  ) : (
    <h3 id={id} className={`${QUESTION} outline-none`} {...(focus ? { ...FOCUS_HERE, tabIndex: -1 } : {})}>
      {children}
    </h3>
  )
}

/**
 * A field's problem, under it. Fields point at it with aria-describedby and
 * take focus; a group of choices has no field to focus, so its error is
 * announced instead (`alert`).
 */
function FieldError({ id, message, alert = false }: { id: string; message?: string; alert?: boolean }) {
  if (!message) return null
  return (
    <p id={id} role={alert ? 'alert' : undefined} className="mt-2 text-sm text-danger-text">
      {message}
    </p>
  )
}

/** Chip backgrounds, written out whole so Tailwind finds every class (the tints of Icon.tsx's CategoryIcon). */
const TINT_BG: Record<CategoryTint, string> = {
  peach: 'bg-tint-peach',
  powder: 'bg-tint-powder',
  cream: 'bg-tint-cream',
  mint: 'bg-tint-mint',
  periwinkle: 'bg-tint-periwinkle',
  pistachio: 'bg-tint-pistachio',
  neutral: 'bg-surface',
}

/** An icon on a soft pastel chip, like a category's. */
function Chip({ icon, tint, className = 'size-10' }: { icon: IconName; tint: CategoryTint; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-control text-ink ${TINT_BG[tint]} ${className}`}>
      <Icon name={icon} className="size-[50%]" />
    </span>
  )
}

/** Each kind's chip: its own tint, so the four read apart at a glance. */
const KIND_TINT: Record<QuickAddKind, CategoryTint> = { spent: 'periwinkle', received: 'pistachio', saved: 'mint', debt: 'peach' }
const GOAL_CHIP: Record<'saved' | 'debt', { icon: IconName; tint: CategoryTint }> = {
  saved: { icon: 'savings', tint: 'mint' },
  debt: { icon: 'debt', tint: 'peach' },
}

const ROW =
  'flex w-full min-w-0 items-center gap-3 rounded-control border border-border-light bg-card text-left transition-colors hover:border-border-control hover:bg-surface aria-pressed:border-accent aria-pressed:bg-accent-bg aria-disabled:cursor-default aria-disabled:hover:border-border-light aria-disabled:hover:bg-card'

/** One answer among several, as a calm full-width row. Choosing it moves the flow on. */
function ChoiceRow({
  pressed,
  onClick,
  chip,
  title,
  detail,
  trailing,
  focus = false,
  disabled = false,
  roomy = false,
}: {
  pressed: boolean
  onClick: () => void
  chip: ReactNode
  title: string
  detail?: string | null
  /** Right-aligned, e.g. an amount. */
  trailing?: ReactNode
  focus?: boolean
  /** Shown, with its line saying why, but not a choice. */
  disabled?: boolean
  /** The first question's options: a little more room. */
  roomy?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={disabled ? undefined : pressed}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      {...focusHere(focus)}
      className={`${ROW} ${roomy ? 'min-h-[4.25rem] px-3.5 py-3' : 'min-h-14 px-3 py-2'}`}
    >
      {chip}
      <span className={`min-w-0 flex-1 ${disabled ? 'opacity-60' : ''}`}>
        {/* An amount sits on the name's line, so the line under it has the row's whole width. */}
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-ink">{title}</span>
          {trailing && <span className="num shrink-0 text-[0.9375rem] text-ink">{trailing}</span>}
        </span>
        {detail && <span className="block truncate text-sm text-foreground-muted">{detail}</span>}
      </span>
      {pressed && !disabled && !trailing && <Icon name="check" className="size-4 shrink-0 text-accent-text" />}
    </button>
  )
}

/* ------------------------------------------------------------------ kind */

export function KindStep({
  draft,
  chosen,
  question,
  questionId,
  tip,
  onPick,
}: Pick<StepProps, 'draft' | 'question' | 'questionId'> & {
  /** The kind already answered (going back, or an entry point's), shown as chosen; null on a fresh start. */
  chosen: QuickAddKind | null
  /** Offer the N shortcut (opened some other way, with shortcuts on). */
  tip: boolean
  onPick: (kind: QuickAddKind) => void
}) {
  return (
    <>
      <Question id={questionId}>{question}</Question>
      {/* Buttons rather than radios: arrow keys on radios would choose, and choosing moves on. */}
      <div role="group" aria-labelledby={questionId} className={`${ANSWERS} grid gap-2.5 sm:grid-cols-2`}>
        {QUICK_ADD_KINDS.map((k) => (
          <ChoiceRow
            key={k.id}
            roomy
            pressed={chosen === k.id}
            // Focus starts on the kind in the draft (Spent on a fresh start), so N then Enter starts a spend.
            focus={draft.kind === k.id}
            onClick={() => onPick(k.id)}
            chip={<Chip icon={k.icon} tint={KIND_TINT[k.id]} />}
            title={k.label}
            detail={k.hint}
          />
        ))}
      </div>
      {tip && (
        <p className="mt-5 hidden text-xs text-foreground-muted pointer-fine:sm:block">
          Tip: press <kbd className="key">N</kbd> anywhere to add one.
        </p>
      )}
    </>
  )
}

/* ---------------------------------------------------------------- amount */

export function AmountStep({ draft, errors, update, ids, question, questionId }: StepProps) {
  const id = `${ids}-amount`
  const [filtered, setFiltered] = useState(false)
  const message = errors.amount ?? (filtered ? MONEY_TYPING_NOTE : undefined)
  return (
    <>
      <Question id={questionId} htmlFor={id}>
        {question}
      </Question>
      <MoneyInput
        id={id}
        {...FOCUS_HERE}
        size="hero"
        className={ANSWERS}
        enterKeyHint="next"
        value={draft.amountText}
        onValueChange={(text) => {
          setFiltered(false)
          update({ amountText: text })
        }}
        onFiltered={() => setFiltered(true)}
        invalid={Boolean(errors.amount)}
        describedBy={message ? `${id}-note` : undefined}
      />
      {/* Polite: the note that a key was left out is read once, without interrupting the typing. */}
      <div aria-live="polite">
        {message && (
          <p id={`${id}-note`} className={`mt-2 text-sm ${errors.amount ? 'text-danger-text' : 'text-foreground-secondary'}`}>
            {message}
          </p>
        )}
      </div>
    </>
  )
}

/* ----------------------------------------------------------------- where */

export function WhereStep({ draft, ctx, errors, update, ids, question, questionId }: StepProps) {
  const id = `${ids}-merchant`
  const spent = draft.kind === 'spent'
  const guess = categoryFor(draft, ctx)
  return (
    <>
      <Question id={questionId} htmlFor={id}>
        {question}
      </Question>
      <MerchantField
        id={id}
        placeholder={spent ? 'e.g. Woolworths, Uber, Netflix' : 'e.g. Salary, refund, gift'}
        value={draft.merchant}
        onChange={(value) => update(typeMerchant(value, draft))}
        merchants={spent ? ctx.merchantIndex : []}
        onPick={(hint) => update(pickFromHistory(hint, draft))}
        error={errors.merchant}
      />
      {spent && (
        // Says, as they type, whether ORORA will file it (and skip the category question).
        <p aria-live="polite" className="mt-4 flex min-h-8 items-center gap-2.5 text-[0.9375rem] text-foreground-secondary">
          {guess.confident && guess.category ? (
            <>
              <CategoryIcon category={guess.category} className="size-8" />
              <span className="min-w-0">{guess.reason}</span>
            </>
          ) : draft.merchant.trim().length >= 2 ? (
            <span className="text-foreground-muted">You’ll choose a category next.</span>
          ) : null}
        </p>
      )}
    </>
  )
}

/** Where-or-who input with autocomplete from the customer's own history (ARIA combobox), its list in the flow below it. */
function MerchantField({
  id,
  placeholder,
  value,
  onChange,
  merchants,
  onPick,
  error,
}: {
  id: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  merchants: MerchantHint[]
  onPick: (hint: MerchantHint) => void
  error?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const options = useMemo(() => matchMerchants(value, merchants, 4), [value, merchants])
  const showList = open && options.length > 0 && !(options.length === 1 && options[0]?.merchant === value)
  const listId = `${id}-list`

  function pick(hint: MerchantHint) {
    onPick(hint)
    setOpen(false)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      const hint = options[active]
      if (hint) {
        // Picks the suggestion instead of moving on to the next question.
        event.preventDefault()
        pick(hint)
      }
    } else if (event.key === 'Escape') {
      // Closes the list, not the dialog.
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <>
      <input
        id={id}
        {...FOCUS_HERE}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        enterKeyHint="next"
        maxLength={MAX_MERCHANT}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        className={`field-input h-14 text-lg ${ANSWERS}`}
      />
      <FieldError id={`${id}-error`} message={error} />
      {showList && (
        <ul id={listId} role="listbox" aria-label="Places you’ve paid before" className="mt-2 flex flex-col gap-0.5">
          {options.map((hint, i) => (
            <li
              key={hint.merchant}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(hint)
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-control px-2.5 py-2 ${i === active ? 'bg-surface' : ''}`}
            >
              <CategoryIcon category={hint.category} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] text-ink">{hint.merchant}</span>
                <span className="block truncate text-sm text-foreground-muted">
                  {CATEGORY_LABELS[hint.category]} · {hint.count} {hint.count === 1 ? 'time' : 'times'}
                </span>
              </span>
              <span className="num shrink-0 text-sm text-foreground-muted">last {formatMoney(hint.lastAmount)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/* -------------------------------------------------------------- category */

export function CategoryStep({
  draft,
  ctx,
  errors,
  ids,
  question,
  questionId,
  onPick,
}: StepProps & { onPick: (category: SpendingCategory) => void }) {
  const guess = categoryFor(draft, ctx)
  const likely = guess.suggestions.map((s) => s.category)
  const rest = SPENDING_CATEGORIES.filter((c) => !likely.includes(c))
  const chosen = guess.category
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      {guess.suggestions.length > 0 && (
        <div role="group" aria-labelledby={questionId} className={`${ANSWERS} flex flex-col gap-2`}>
          {guess.suggestions.map((s) => (
            <ChoiceRow
              key={s.category}
              pressed={chosen === s.category}
              focus={chosen === s.category}
              onClick={() => onPick(s.category)}
              chip={<CategoryIcon category={s.category} className="size-10" />}
              title={CATEGORY_LABELS[s.category]}
              detail={s.reason}
            />
          ))}
        </div>
      )}
      {likely.length > 0 && (
        <p id={`${ids}-others`} className="mt-5 text-sm text-foreground-secondary">
          Or something else
        </p>
      )}
      <div
        role="group"
        aria-labelledby={likely.length > 0 ? `${ids}-others` : questionId}
        className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${likely.length > 0 ? 'mt-2' : ANSWERS}`}
      >
        {rest.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={chosen === c}
            onClick={() => onPick(c)}
            title={CATEGORY_LABELS[c]}
            {...focusHere(chosen === c)}
            // A touch smaller than the likely ones above, so "Subscriptions" fits three across.
            className={`${ROW} min-h-11 gap-2 py-1.5 pr-2 pl-1.5 text-sm text-ink`}
          >
            <CategoryIcon category={c} className="size-7" />
            <span className="truncate">{CATEGORY_SHORT_LABELS[c]}</span>
          </button>
        ))}
      </div>
      <FieldError id={`${ids}-category-error`} message={errors.category} alert />
    </>
  )
}

/* ------------------------------------------------------------------ goal */

/** One quiet line under a goal's name: what's left, never a bar. */
function goalLine(row: GoalRow | undefined) {
  if (!row) return undefined
  if (row.goal.kind === 'debt') return `${formatMoneyWhole(row.current)} owed`
  return row.remaining > 0 ? `${formatMoneyWhole(row.remaining)} to go` : 'Reached'
}

export function GoalStep({
  draft,
  ctx,
  errors,
  update,
  ids,
  question,
  questionId,
  dashboard,
  onPick,
}: StepProps & { dashboard: Pick<Dashboard, 'goals'>; onPick: (goalId: string) => void }) {
  const kind: 'saved' | 'debt' = draft.kind === 'debt' ? 'debt' : 'saved'
  const goals = goalsFor(kind, ctx)
  if (goals.length === 0) {
    return (
      <>
        <Question id={questionId}>{question}</Question>
        <div className={`${ANSWERS} flex flex-col items-center gap-3 text-center`}>
          <Illustration name={kind === 'saved' ? 'jar' : 'card'} className="w-28 sm:w-32" />
          <p className="max-w-xs text-[0.9375rem] leading-relaxed text-foreground-secondary">
            {kind === 'saved'
              ? 'You don’t have a savings goal yet. Make one, and you can put money towards it from here.'
              : 'You aren’t tracking a debt yet. Add one, and you can note payments against it from here.'}
          </p>
        </div>
      </>
    )
  }
  const rows = new Map(dashboard.goals.map((g) => [g.goal.id, g]))
  const chosen = goals.some((g) => g.id === draft.goalId) ? draft.goalId : null
  return (
    <>
      <Question id={questionId} focus={!chosen}>
        {question}
      </Question>
      <div className={ANSWERS}>
        <Segmented
          hideLabel
          label={kind === 'saved' ? 'Into or out of savings' : 'Paid off or borrowed'}
          value={draft.direction}
          onChange={(value) => update({ direction: value as Direction })}
          options={[
            { value: 'toward', label: DIRECTION_LABELS[kind].toward },
            { value: 'away', label: DIRECTION_LABELS[kind].away },
          ]}
        />
      </div>
      <div role="group" aria-labelledby={questionId} className="mt-3 flex flex-col gap-2">
        {goals.map((g) => (
          <ChoiceRow
            key={g.id}
            pressed={chosen === g.id}
            focus={chosen === g.id}
            onClick={() => onPick(g.id)}
            chip={<Chip {...GOAL_CHIP[kind]} />}
            title={g.name}
            detail={goalLine(rows.get(g.id))}
          />
        ))}
      </div>
      <FieldError id={`${ids}-goal-error`} message={errors.goal} alert />
    </>
  )
}

/* ------------------------------------------------------------------ link */

/**
 * "Is it already in your transactions?": the likely ones from the last two
 * months, a search over everything, and "It's not there", which goes on to
 * the amount. A transaction that already counts towards a goal shows which,
 * and can't be picked.
 */
export function LinkStep({
  draft,
  ctx,
  errors,
  ids,
  question,
  questionId,
  onPick,
  onNotThere,
}: StepProps & { onPick: (transaction: DashboardTransaction) => void; onNotThere: () => void }) {
  const goal = goalOf(draft, ctx)
  const [query, setQuery] = useState('')
  const candidates = useMemo(() => (goal ? linkCandidates(ctx.transactions, goal, ctx.goals, ctx.today) : []), [ctx, goal])
  // One more than is shown, to know whether to say there are more.
  const results = useMemo(() => searchTransactions(ctx.transactions, query, MAX_RESULTS + 1), [ctx.transactions, query])
  const searching = query.trim().length > 0
  const picked = draft.linkId ? ctx.transactions.find((t) => t.id === draft.linkId) : undefined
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
      <p className="mt-1.5 text-[0.9375rem] text-foreground-secondary">Pick it, so it’s only counted once.</p>
      <div className={`relative ${ANSWERS}`}>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-foreground-muted" />
        <input
          id={searchId}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Search your transactions"
          placeholder="Search by name or amount"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
          className="field-input pl-10"
        />
      </div>
      {rows.length > 0 && (
        <>
          <p id={`${ids}-rows`} className="mt-4 text-sm text-foreground-muted">
            {searching ? 'Matches' : 'From the last two months'}
          </p>
          <div role="group" aria-labelledby={`${ids}-rows`} className="mt-2 flex flex-col gap-2">
            {rows.map((t) => {
              const status = goal ? linkStatus(t, goal, ctx.goals, ctx.transactions) : null
              const blocked = status !== null && !status.ok
              return (
                <ChoiceRow
                  key={t.id}
                  pressed={draft.linkId === t.id}
                  focus={draft.linkId === t.id}
                  disabled={blocked && draft.linkId !== t.id}
                  onClick={() => onPick(t)}
                  chip={<CategoryIcon category={t.bankCategory} className="size-10" />}
                  title={t.merchant}
                  detail={(status && statusLine(status)) ?? linkRowDetail(t, ctx.accounts, ctx.today)}
                  trailing={formatSignedMoney(t.amount)}
                />
              )
            })}
          </div>
        </>
      )}
      {searching && (rows.length === 0 || results.length > MAX_RESULTS) && (
        <p role="status" className="mt-2.5 text-sm text-foreground-muted">
          {rows.length === 0 ? `Nothing matches “${query.trim()}”.` : 'Showing the newest. Type more to narrow it down.'}
        </p>
      )}
      <div className="mt-2">
        <ChoiceRow
          pressed={notThere}
          focus={notThere}
          onClick={onNotThere}
          chip={<Chip icon="plus" tint="neutral" />}
          title="It’s not there"
          detail="Add the amount yourself"
        />
      </div>
      <FieldError id={`${ids}-link-error`} message={errors.link} alert />
    </>
  )
}

/* --------------------------------------------------------------- details */

export function DetailsStep({
  draft,
  ctx,
  errors,
  update,
  ids,
  question,
  questionId,
  noteOpen,
  onOpenNote,
}: StepProps & { noteOpen: boolean; onOpenNote: () => void }) {
  const spent = draft.kind === 'spent'
  const received = draft.kind === 'received'
  return (
    <>
      <Question id={questionId}>{question}</Question>
      <div className={`${ANSWERS} flex flex-col gap-5`}>
        <DateField
          id={`${ids}-date`}
          value={draft.date}
          onChange={(date) => update({ date })}
          min={ctx.historyFrom}
          max={ctx.today}
          error={errors.date}
        />
        {(spent || received) && <AccountField draft={draft} ctx={ctx} update={update} ids={ids} error={errors.account} />}
        {spent && ctx.customBudgets.length > 0 && (
          <SelectField
            id={`${ids}-budget`}
            focusKey="budget"
            className=""
            label="Also count it towards"
            value={draft.budgetId}
            onChange={(budgetId) => update({ budgetId })}
            options={[{ value: '', label: 'Just its category' }, ...ctx.customBudgets.map((b) => ({ value: b.id, label: b.name }))]}
          />
        )}
        {received && ctx.savingsGoals.length > 0 && (
          <SelectField
            id={`${ids}-income-goal`}
            focusKey="income-goal"
            className=""
            label="Put it towards a goal?"
            value={draft.incomeGoalId}
            onChange={(incomeGoalId) => update({ incomeGoalId })}
            options={[{ value: '', label: 'No, keep it in my account' }, ...ctx.savingsGoals.map((g) => ({ value: g.id, label: g.name }))]}
          />
        )}
        {noteOpen || draft.note ? (
          <div>
            <label htmlFor={`${ids}-note`} className={LABEL}>
              Note <span className="text-foreground-muted">(optional)</span>
            </label>
            <input
              id={`${ids}-note`}
              data-focus-key="note"
              maxLength={MAX_NOTE}
              enterKeyHint="next"
              autoComplete="off"
              placeholder="What it was for"
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note ? `${ids}-note-error` : undefined}
              className="field-input mt-1.5"
            />
            <FieldError id={`${ids}-note-error`} message={errors.note} />
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenNote}
            className="-my-2 inline-flex min-h-10 items-center gap-1.5 self-start rounded-control text-sm text-accent-text hover:underline"
          >
            <Icon name="pencil" className="size-4" />
            Add a note
          </button>
        )}
      </div>
    </>
  )
}

/** Paid with / into: a pill for two accounts, a list for more, a quiet line when there's no choice. */
function AccountField({
  draft,
  ctx,
  update,
  ids,
  error,
}: Pick<StepProps, 'draft' | 'ctx' | 'update' | 'ids'> & { error?: string }) {
  const label = draft.kind === 'received' ? 'Into' : 'Paid with'
  if (ctx.payable.length <= 1) {
    const name = ctx.payable.length ? accountLabel(draft.accountId, ctx) : MANUAL_ACCOUNT_LABEL.toLowerCase()
    return (
      <p className="text-sm text-foreground-muted">
        {label} {name}
      </p>
    )
  }
  if (ctx.payable.length === 2) {
    return (
      <div data-focus-key="account">
        <Segmented
          label={label}
          value={draft.accountId}
          onChange={(accountId) => update({ accountId })}
          options={ctx.payable.map((a) => ({ value: a.id, label: a.name, detail: `·· ${a.mask}` }))}
        />
        <FieldError id={`${ids}-account-error`} message={error} />
      </div>
    )
  }
  return (
    <fieldset data-focus-key="account">
      <legend className={LABEL}>{label}</legend>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {ctx.payable.map((a) => (
          <label
            key={a.id}
            className="flex cursor-pointer items-center gap-3 rounded-control border border-border-light px-3.5 py-2 transition-colors hover:border-border-control has-[:checked]:border-accent has-[:checked]:bg-accent-bg has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus"
          >
            <input
              type="radio"
              name={`${ids}-account`}
              className="sr-only"
              checked={draft.accountId === a.id}
              onChange={() => update({ accountId: a.id })}
            />
            <Icon name={a.kind === 'credit' ? 'debt' : 'bank'} className="size-4 shrink-0 text-foreground-secondary" />
            <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-ink">{a.name}</span>
            <span className="num shrink-0 text-sm text-foreground-muted">·· {a.mask}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${ids}-account-error`} message={error} />
    </fieldset>
  )
}

function DateField({
  id,
  value,
  onChange,
  min,
  max,
  error,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  min?: string
  max: string
  error?: string
}) {
  const presets = [
    { label: 'Today', value: max },
    { label: 'Yesterday', value: addDays(max, -1) },
  ]
  const onPreset = presets.some((p) => p.value === value)
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        Date
      </label>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {presets.map((preset) => {
          const pressed = value === preset.value
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(preset.value)}
              {...focusHere(pressed)}
              data-focus-key={pressed ? 'date' : undefined}
              // Enter on the day already chosen moves the flow on (the form handles it); on the other, it picks that day.
              data-enter-submits={pressed ? '' : undefined}
              className="btn btn-secondary min-h-10 px-3.5 text-sm font-normal aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
            >
              {preset.label}
            </button>
          )
        })}
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          {...focusHere(!onPreset)}
          data-focus-key={onPreset ? undefined : 'date'}
          aria-label={`Date, ${formatDay(value)}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="field-input min-h-10 w-[10.5rem] py-2"
        />
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}

/* ---------------------------------------------------------------- review */

const TONE: Record<Effect['tone'], string> = {
  good: 'text-success-text',
  warn: 'text-warning-text',
  bad: 'text-danger-text',
  neutral: 'text-ink',
}

/** How the answers read back: quiet underlined words that open their step again. */
const ANSWER =
  'rounded-sm text-ink underline decoration-border-control decoration-dotted decoration-[1.5px] underline-offset-[6px] transition-colors hover:text-accent-text hover:decoration-accent'

export function ReviewStep({
  draft,
  ctx,
  question,
  questionId,
  dashboard,
  onEdit,
}: Pick<StepProps, 'draft' | 'ctx' | 'question' | 'questionId'> & {
  dashboard: Pick<Dashboard, 'budgets' | 'goals'>
  onEdit: (step: StepId, focus?: string) => void
}) {
  const link = buildLink(draft, ctx)
  const tx = link ? null : buildTransaction(draft, ctx)
  const linked = link ? linkEffects(link, dashboard) : null
  const effects = linked ? linked.effects : tx ? effectsOf(tx, dashboard) : []
  const note = draft.note.trim()
  return (
    <>
      <Question id={questionId}>{question}</Question>
      <p className={`${ANSWERS} text-xl leading-[2.1] text-foreground-secondary sm:text-[1.3125rem] sm:leading-[1.8]`}>
        {reviewParts(draft, ctx).map((part, i) =>
          part.step ? (
            <button
              key={i}
              type="button"
              onClick={() => onEdit(part.step!, part.focus)}
              aria-label={`Change ${part.what}, ${part.text}`}
              className={ANSWER}
            >
              {part.text}
            </button>
          ) : (
            <Fragment key={i}>{part.text}</Fragment>
          ),
        )}
      </p>
      {/* A linked transaction keeps its own note; a new one can have one. */}
      {!link && (
        <div className="mt-2">
          {note ? (
            <button type="button" onClick={() => onEdit('details', 'note')} aria-label={`Change note, ${note}`} className={`${ANSWER} text-left text-[0.9375rem] text-foreground-secondary`}>
              “{note}”
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onEdit('details', 'note')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-control text-sm text-foreground-muted transition-colors hover:text-accent-text"
            >
              <Icon name="pencil" className="size-4" />
              Add a note
            </button>
          )}
        </div>
      )}
      {(tx || link) && (
        <div className="mt-5 text-[0.9375rem] leading-relaxed text-foreground-secondary sm:mt-6">
          {effects.length === 0 && tx ? (
            <p>{noEffectLine(tx)}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {effects.slice(0, 2).map((e) => (
                <li key={e.key}>
                  {e.label} goes from <span className="num">{e.from}</span> to <span className={`num ${TONE[e.tone]}`}>{e.to}</span>.
                </li>
              ))}
              {effects.length > 2 && <li className="text-foreground-muted">…and {effects.length - 2} more.</li>}
              {linked?.spending && <li>{linked.spending}</li>}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
