import { usePostHog } from '@posthog/react'
import { useNavigate } from '@tanstack/react-router'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import FormAlert from '~/components/ui/FormAlert'
import { CategoryIcon, Icon, type IconName } from '~/components/ui/Icon'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { usePreferences } from '~/lib/preferences'
import { useSpending } from '~/hooks/useSpending'
import { addDays, formatDay, inRange, todayIso } from '~/lib/dates'
import { formatMoney, formatMoneyWhole, formatPercent, parseRandsToCents } from '~/lib/money'
import { CATEGORY_LABELS, CATEGORY_SHORT_LABELS, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import { AUTO_PICK, matchMerchants, suggestCategories, type MerchantHint } from '~/lib/spending/classify'
import { newManualId } from '~/lib/spending/client'
import { countsToward, goalEffect, type Dashboard } from '~/lib/spending/insights'
import type { Transaction } from '~/lib/spending/schema'
import { focusFirstInvalid } from './Plan'

export type QuickAddKind = 'spent' | 'received' | 'saved' | 'debt'

/** Open the form already pointed at something, e.g. "Add money" on a goal. */
export type QuickAddPreset = { kind?: QuickAddKind; goalId?: string; direction?: Direction }

/** Towards the goal (saved more, paid debt off) or away from it (took savings out, borrowed more). */
type Direction = 'toward' | 'away'

const QuickAddContext = createContext<{ openQuickAdd: (preset?: QuickAddPreset) => void } | null>(null)

/**
 * Owns the "Add a transaction" dialog for the dashboard. Open it from any
 * button with useQuickAdd(), or press N anywhere outside a text field.
 */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<(QuickAddPreset & { nonce: number }) | null>(null)
  const [dirty, setDirty] = useState(false)
  const { dashboard } = useSpending()
  const { shortcuts } = usePreferences()
  const ready = dashboard !== null

  const openQuickAdd = useCallback((next: QuickAddPreset = {}) => {
    setDirty(false)
    setPreset({ ...next, nonce: Date.now() })
  }, [])
  const close = useCallback(() => setPreset(null), [])

  // Single-key shortcut (WCAG 2.1.4): off-switch in Profile › Preferences, ignored while typing or loading.
  useEffect(() => {
    if (!shortcuts || !ready) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"], dialog')) return
      event.preventDefault()
      openQuickAdd()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openQuickAdd, shortcuts, ready])

  const value = useMemo(() => ({ openQuickAdd }), [openQuickAdd])

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      <Dialog
        open={preset !== null && ready}
        onClose={close}
        dirty={dirty}
        title="Add a transaction"
        description="We'll sort it into the right category, budget or goal."
        size="wide"
      >
        {preset && dashboard && (
          <QuickAddForm key={preset.nonce} preset={preset} dashboard={dashboard} onDone={close} onDirty={setDirty} />
        )}
      </Dialog>
    </QuickAddContext.Provider>
  )
}

export function useQuickAdd() {
  const context = useContext(QuickAddContext)
  if (!context) throw new Error('useQuickAdd must be used inside <QuickAddProvider>')
  return context
}

const KINDS: { id: QuickAddKind; label: string; hint: string; icon: IconName }[] = [
  { id: 'spent', label: 'Spent', hint: 'Money out', icon: 'shopping' },
  { id: 'received', label: 'Received', hint: 'Money in', icon: 'income' },
  { id: 'saved', label: 'Saved', hint: 'Savings goal', icon: 'savings' },
  { id: 'debt', label: 'Debt', hint: 'Pay off or borrow', icon: 'debt' },
]

const DIRECTION_LABELS: Record<'saved' | 'debt', Record<Direction, string>> = {
  saved: { toward: 'Put money in', away: 'Took money out' },
  debt: { toward: 'Paid some off', away: 'Borrowed more' },
}

type Effect = { key: string; icon: IconName; label: string; from: string; to: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }

const leftOrOver = (cents: number) => (cents >= 0 ? `${formatMoneyWhole(cents)} left` : `${formatMoneyWhole(-cents)} over`)

/** What saving this transaction would do to every budget and goal it touches. */
function effectsOf(tx: Transaction, d: Dashboard): Effect[] {
  const effects: Effect[] = []
  for (const row of d.budgets.rows) {
    if (!inRange(tx.date, row.window) || !countsToward(tx, row.budget)) continue
    const after = row.remaining - Math.abs(tx.amount)
    effects.push({
      key: `budget-${row.id}`,
      icon: row.category ?? 'flag',
      label: `${row.name} budget`,
      from: leftOrOver(row.remaining),
      to: leftOrOver(after),
      tone: after < 0 ? 'bad' : after < row.limit * 0.1 ? 'warn' : 'neutral',
    })
  }
  for (const row of d.goals) {
    const move = goalEffect(tx, row.goal)
    if (!move) continue
    if (row.goal.kind === 'save') {
      const after = Math.max(0, row.current + move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'savings',
        label: row.goal.name,
        from: `${formatMoneyWhole(row.current)} saved`,
        to: `${formatMoneyWhole(after)} · ${formatPercent(Math.min(1, after / row.goal.target))}`,
        tone: move > 0 ? 'good' : 'warn',
      })
    } else {
      const after = Math.max(0, row.current - move)
      effects.push({
        key: `goal-${row.goal.id}`,
        icon: 'debt',
        label: row.goal.name,
        from: `${formatMoneyWhole(row.current)} owed`,
        to: `${formatMoneyWhole(after)} owed`,
        tone: move > 0 ? 'good' : 'bad',
      })
    }
  }
  return effects
}

function QuickAddForm({
  preset,
  dashboard: d,
  onDone,
  onDirty,
}: {
  preset: QuickAddPreset
  dashboard: Dashboard
  onDone: () => void
  onDirty: (dirty: boolean) => void
}) {
  const { meta, addTransaction, removeTransaction } = useSpending()
  const posthog = usePostHog()
  const { notify } = useToast()
  const safely = useSafeAction()
  const navigate = useNavigate()
  const ids = useId()

  const savingsGoals = d.goals.filter((g) => g.goal.kind === 'save').map((g) => g.goal)
  const debtGoals = d.goals.filter((g) => g.goal.kind === 'debt').map((g) => g.goal)
  const customBudgets = d.budgets.rows.filter((r) => r.category === null && r.phase !== 'ended')
  const presetGoal = d.goals.find((g) => g.goal.id === preset.goalId)?.goal
  const today = todayIso()

  const [kind, setKind] = useState<QuickAddKind>(preset.kind ?? (presetGoal ? (presetGoal.kind === 'save' ? 'saved' : 'debt') : 'spent'))
  const [amountText, setAmountText] = useState('')
  const [merchant, setMerchant] = useState('')
  const [pickedCategory, setPickedCategory] = useState<SpendingCategory | null>(null)
  /** Why the picked category was picked, when it came from history rather than a tap. */
  const [pickReason, setPickReason] = useState<string | null>(null)
  const [direction, setDirection] = useState<Direction>(preset.direction ?? 'toward')
  const [goalId, setGoalId] = useState(preset.goalId ?? '')
  const [incomeGoalId, setIncomeGoalId] = useState('')
  const [budgetId, setBudgetId] = useState('')
  const [accountId, setAccountId] = useState(d.accounts.find((a) => a.kind === 'cheque')?.id ?? d.accounts[0]?.id ?? 'acc_manual')
  const [date, setDate] = useState(today)
  const [errors, setErrors] = useState<Partial<Record<'amount' | 'category' | 'goal' | 'date', string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => onDirty(Boolean(amountText.trim() || merchant.trim())), [amountText, merchant, onDirty])

  const goalsForKind = kind === 'saved' ? savingsGoals : kind === 'debt' ? debtGoals : []
  const goal = goalsForKind.find((g) => g.id === goalId) ?? goalsForKind[0]
  const amount = parseRandsToCents(amountText)

  // Classification: the customer's own history first, keyword rules second.
  const suggestions = useMemo(
    () => (kind === 'spent' ? suggestCategories(merchant, d.merchantIndex) : []),
    [kind, merchant, d.merchantIndex],
  )
  const auto = suggestions[0] && suggestions[0].confidence >= AUTO_PICK ? suggestions[0] : undefined
  const category = pickedCategory ?? auto?.category ?? null

  const draft = useMemo((): Transaction | null => {
    if (!amount || amount <= 0) return null
    const base = { id: 'draft', date, accountId, source: 'manual' as const }
    switch (kind) {
      case 'spent':
        if (!category) return null
        return {
          ...base,
          merchant: merchant.trim() || CATEGORY_LABELS[category],
          description: '',
          category,
          amount: -amount,
          ...(budgetId && { budgetId }),
        }
      case 'received': {
        const target = savingsGoals.find((g) => g.id === incomeGoalId)
        return {
          ...base,
          merchant: merchant.trim() || 'Money in',
          description: target ? `Towards ${target.name}` : '',
          category: 'income',
          amount,
          ...(target && { goalId: target.id }),
        }
      }
      case 'saved':
      case 'debt':
        if (!goal) return null
        return {
          ...base,
          merchant: goal.name,
          description: DIRECTION_LABELS[kind][direction],
          category: kind === 'saved' ? 'savings' : 'debt',
          amount: direction === 'toward' ? -amount : amount,
          goalId: goal.id,
        }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, date, accountId, kind, category, merchant, budgetId, incomeGoalId, goal, direction])

  const effects = draft ? effectsOf(draft, d) : []

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const next: typeof errors = {}
    if (!amount || amount <= 0) next.amount = 'Enter an amount, like 250 or 99,95'
    if (kind === 'spent' && !category) next.category = 'Pick a category'
    if ((kind === 'saved' || kind === 'debt') && !goal) next.goal = 'Choose a goal first'
    if (date > today) next.date = 'The date can’t be in the future'
    setErrors(next)
    if (Object.keys(next).length || !draft) return focusFirstInvalid(form)

    const transaction = { ...draft, id: newManualId() }
    setSaving(true)
    setFormError(null)
    try {
      await addTransaction(transaction)
      posthog.capture('transaction_added', {
        transaction_type: kind,
        category: transaction.category,
        has_goal: Boolean(transaction.goalId),
      })
      onDone()
      notify({
        message: summarize(transaction),
        action: { label: 'Undo', onClick: () => void safely(() => removeTransaction(transaction.id)) },
      })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'That didn’t save. Please try again.')
      setSaving(false)
    }
  }

  function createGoal(kindToCreate: 'save' | 'debt') {
    onDone()
    void navigate({ to: '/dashboard/budgets', search: (prev) => ({ ...prev, create: kindToCreate }) })
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />

        <fieldset>
          <legend className="sr-only">What happened?</legend>
          <div className="grid grid-cols-4 gap-2">
            {KINDS.map((k) => (
              <label
                key={k.id}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-control border border-border-light px-1 py-2.5 text-center transition-colors hover:border-border-control has-[:checked]:border-accent has-[:checked]:bg-accent-bg has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus"
              >
                <input
                  type="radio"
                  name="kind"
                  className="sr-only"
                  checked={kind === k.id}
                  onChange={() => {
                    setKind(k.id)
                    setErrors({})
                  }}
                />
                <Icon name={k.icon} className="size-5 text-accent-text" />
                <span className="text-sm leading-tight font-semibold text-ink">{k.label}</span>
                <span className="hidden text-[11px] leading-tight text-foreground-muted sm:block">{k.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Fastest path, in tab order: amount, where, (category picks itself), Enter. */}
        <div className={`mt-4 grid gap-3 ${kind === 'spent' || kind === 'received' ? 'sm:grid-cols-[11rem_1fr]' : ''}`}>
          <div>
            <label htmlFor={`${ids}-amount`} className="text-sm font-semibold text-ink">
              Amount
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-xl font-bold text-foreground-muted">R</span>
              <input
                id={`${ids}-amount`}
                data-autofocus
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value)
                  setErrors((p) => ({ ...p, amount: undefined }))
                }}
                aria-invalid={errors.amount ? true : undefined}
                aria-describedby={errors.amount ? `${ids}-amount-error` : undefined}
                className="field-input num h-14 pl-9 text-2xl font-bold"
              />
            </div>
            {errors.amount && (
              <p id={`${ids}-amount-error`} className="mt-1 text-xs font-medium text-danger-text">
                {errors.amount}
              </p>
            )}
          </div>
          {(kind === 'spent' || kind === 'received') && (
          <MerchantField
            id={`${ids}-merchant`}
            label={kind === 'spent' ? 'Where or what?' : 'From'}
            placeholder={kind === 'spent' ? 'e.g. Woolworths, Uber, Netflix' : 'e.g. Salary, refund, gift'}
            value={merchant}
            onChange={(value) => {
              setMerchant(value)
              if (pickReason) {
                setPickedCategory(null)
                setPickReason(null)
              }
            }}
            merchants={kind === 'spent' ? d.merchantIndex : []}
            onPick={(hint) => {
              setMerchant(hint.merchant)
              setPickedCategory(hint.category)
              setPickReason(
                `Filed like your ${hint.count === 1 ? 'last' : `${hint.count}`} ${hint.merchant} purchase${hint.count === 1 ? '' : 's'}`,
              )
              if (!amountText) setAmountText(String(hint.lastAmount / 100).replace('.', ','))
            }}
          />
        )}
        </div>

        {kind === 'spent' && (
          <fieldset className="mt-4" aria-describedby={errors.category ? `${ids}-category-error ${ids}-why` : `${ids}-why`}>
            <legend className="text-sm font-semibold text-ink">Category</legend>
            <p id={`${ids}-why`} className="mt-0.5 min-h-5 text-xs text-foreground-secondary">
              {pickedCategory ? (
                pickReason ? (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="sparkle" className="size-3.5 text-accent-text" />
                    {pickReason}
                  </span>
                ) : (
                  'Chosen by you'
                )
              ) : auto ? (
                <span className="inline-flex items-center gap-1">
                  <Icon name="sparkle" className="size-3.5 text-accent-text" />
                  {auto.reason}
                </span>
              ) : merchant.trim().length >= 2 ? (
                'Not sure about this one. Pick a category below.'
              ) : (
                'Type where you spent it and we’ll suggest one.'
              )}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {SPENDING_CATEGORIES.map((c, i) => {
                const checked = category === c
                const suggested = !pickedCategory && suggestions.some((sg) => sg.category === c)
                return (
                  <label
                    key={c}
                    title={CATEGORY_LABELS[c]}
                    className={`relative flex min-h-10 min-w-0 cursor-pointer items-center gap-1.5 rounded-control border px-2 text-xs font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
                      checked
                        ? 'border-accent bg-accent-bg text-accent-text'
                        : 'border-border-light text-foreground-secondary hover:border-border-control hover:text-ink'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${ids}-category`}
                      value={c}
                      checked={checked}
                      onChange={() => {
                        setPickedCategory(c)
                        setPickReason(null)
                        setErrors((p) => ({ ...p, category: undefined }))
                      }}
                      aria-invalid={errors.category && i === 0 ? true : undefined}
                      className="sr-only"
                    />
                    <Icon name={c} className="size-4 shrink-0" />
                    <span className="truncate">{CATEGORY_SHORT_LABELS[c]}</span>
                    {suggested && !checked && (
                      <span className="absolute -top-1.5 -right-1 rounded-full bg-highlight px-1.5 text-[10px] leading-4 font-bold text-on-highlight">
                        likely
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
            {errors.category && (
              <p id={`${ids}-category-error`} className="mt-1 text-xs font-medium text-danger-text">
                {errors.category}
              </p>
            )}
          </fieldset>
        )}

        {(kind === 'saved' || kind === 'debt') && (
          <div className="mt-4">
            <Segmented
              label={kind === 'saved' ? 'Into or out of savings' : 'Paid off or borrowed'}
              value={direction}
              onChange={(v) => setDirection(v as Direction)}
              options={[
                { value: 'toward', label: DIRECTION_LABELS[kind].toward },
                { value: 'away', label: DIRECTION_LABELS[kind].away },
              ]}
            />
            {goalsForKind.length > 0 ? (
              <SelectField
                id={`${ids}-goal`}
                label={kind === 'saved' ? 'Savings goal' : 'Debt'}
                value={goal?.id ?? ''}
                onChange={setGoalId}
                options={goalsForKind.map((g) => ({ value: g.id, label: g.name }))}
                error={errors.goal}
              />
            ) : (
              <div className="mt-3 rounded-control border border-dashed border-border-control p-3 text-sm text-foreground-secondary">
                {kind === 'saved' ? 'You don’t have a savings goal yet.' : 'You aren’t tracking any debt yet.'}{' '}
                <button
                  type="button"
                  className="font-semibold text-accent-text hover:underline"
                  onClick={() => createGoal(kind === 'saved' ? 'save' : 'debt')}
                >
                  {kind === 'saved' ? 'Create a savings goal' : 'Add a debt to pay off'}
                </button>
              </div>
            )}
          </div>
        )}

        {d.accounts.length > 1 && kind !== 'saved' && kind !== 'debt' && (
          <div className="mt-4">
            <Segmented
              label={kind === 'spent' ? 'Paid with' : 'Into'}
              value={accountId}
              onChange={setAccountId}
              options={d.accounts
                .filter((a) => a.origin !== 'statement')
                .map((a) => ({ value: a.id, label: `${a.name} ·· ${a.mask}` }))}
            />
          </div>
        )}

        {kind === 'spent' && customBudgets.length > 0 && (
          <SelectField
            id={`${ids}-budget`}
            label="Also count it towards"
            value={budgetId}
            onChange={setBudgetId}
            options={[{ value: '', label: 'Just its category' }, ...customBudgets.map((b) => ({ value: b.id, label: b.name }))]}
          />
        )}

        {kind === 'received' && savingsGoals.length > 0 && (
          <SelectField
            id={`${ids}-income-goal`}
            label="Put it towards a goal?"
            value={incomeGoalId}
            onChange={setIncomeGoalId}
            options={[{ value: '', label: 'No, keep it in my account' }, ...savingsGoals.map((g) => ({ value: g.id, label: g.name }))]}
          />
        )}

        <div className="mt-4">
          <DateField id={`${ids}-date`} value={date} onChange={setDate} min={meta?.historyFrom} max={today} error={errors.date} />
        </div>

        <EffectsPreview
          draft={draft}
          effects={effects}
          missing={
            !amount
              ? 'Enter an amount to see how it affects your budgets and goals.'
              : kind === 'spent' && !category
                ? 'Pick a category to see which budgets it counts towards.'
                : (kind === 'saved' || kind === 'debt') && !goal
                  ? 'Choose a goal to see the change.'
                  : null
          }
        />
      </DialogBody>

      <DialogFooter>
        <span className="mr-auto hidden text-xs text-foreground-muted sm:inline">
          Tip: press <kbd className="rounded border border-border px-1 font-mono">N</kbd> to add from anywhere
        </span>
        <button type="button" onClick={onDone} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary px-5">
          {saving ? 'Adding…' : amount ? `Add ${formatMoney(amount)}` : 'Add'}
        </button>
      </DialogFooter>
    </form>
  )
}

function summarize(t: Transaction) {
  const money = formatMoney(Math.abs(t.amount))
  switch (t.category) {
    case 'income':
      return `Added ${money} from ${t.merchant}${t.goalId ? `, towards ${t.description.replace('Towards ', '')}` : ''}`
    case 'savings':
      return t.amount < 0 ? `${money} into ${t.merchant}` : `${money} out of ${t.merchant}`
    case 'debt':
      return t.amount < 0 ? `${money} paid off ${t.merchant}` : `${money} more borrowed on ${t.merchant}`
    default:
      return `Added ${money} at ${t.merchant} to ${CATEGORY_LABELS[t.category]}`
  }
}

function EffectsPreview({ draft, effects, missing }: { draft: Transaction | null; effects: Effect[]; missing: string | null }) {
  const toneClass = { good: 'text-success-text', warn: 'text-warning-text', bad: 'text-danger-text', neutral: 'text-ink' }
  return (
    <section aria-label="What this changes" className="mt-4 rounded-control bg-surface p-3">
      <h3 className="text-xs font-bold tracking-wide text-foreground-secondary uppercase">What this changes</h3>
      {!draft ? (
        <p className="mt-1 text-sm text-foreground-muted">{missing ?? 'Fill in the details above to see the change.'}</p>
      ) : effects.length === 0 ? (
        <p className="mt-1 text-sm text-foreground-secondary">
          {draft.category === 'income'
            ? 'Counts as money in for the month.'
            : draft.amount < 0 && draft.category !== 'savings' && draft.category !== 'debt'
              ? `Counts as ${CATEGORY_LABELS[draft.category].toLowerCase()} spending. No budget covers it yet.`
              : 'No goal is affected.'}
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {effects.map((e) => (
            <li key={e.key} className="flex items-center gap-2.5 text-sm">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-foreground-secondary">
                <Icon name={e.icon} className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{e.label}</span>
              <span className="num shrink-0 text-xs text-foreground-muted">{e.from}</span>
              <Icon name="arrow-right" className="size-3.5 shrink-0 text-foreground-muted" />
              <span className={`num shrink-0 text-xs font-bold ${toneClass[e.tone]}`}>{e.to}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Merchant input with autocomplete from the customer's own history (ARIA combobox). */
function MerchantField({
  id,
  label,
  placeholder,
  value,
  onChange,
  merchants,
  onPick,
}: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  merchants: MerchantHint[]
  onPick: (hint: MerchantHint) => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const options = useMemo(() => matchMerchants(value, merchants), [value, merchants])
  const showList = open && options.length > 0 && !(options.length === 1 && options[0]?.merchant === value)
  const listId = `${id}-list`

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (event.key === 'Enter') {
      const hint = options[active]
      if (hint) {
        event.preventDefault()
        onPick(hint)
        setOpen(false)
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        autoComplete="off"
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
        className="field-input mt-1 h-14"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-control border border-border-light bg-card py-1 shadow-[var(--shadow-pop)]"
        >
          {options.map((hint, i) => (
            <li
              key={hint.merchant}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                onPick(hint)
                setOpen(false)
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm ${i === active ? 'bg-surface' : ''}`}
            >
              <CategoryIcon category={hint.category} className="size-7" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{hint.merchant}</span>
                <span className="block text-xs text-foreground-muted">
                  {CATEGORY_LABELS[hint.category]} · {hint.count} {hint.count === 1 ? 'time' : 'times'}
                </span>
              </span>
              <span className="num text-xs text-foreground-secondary">last {formatMoneyWhole(hint.lastAmount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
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
  const yesterday = addDays(max, -1)
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        Date
      </label>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {[
          { label: 'Today', value: max },
          { label: 'Yesterday', value: yesterday },
        ].map((preset) => (
          <button
            key={preset.label}
            type="button"
            aria-pressed={value === preset.value}
            onClick={() => onChange(preset.value)}
            className="btn btn-secondary min-h-10 px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent-text"
          >
            {preset.label}
          </button>
        ))}
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          aria-label={`Date, ${formatDay(value)}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="field-input min-h-10 w-[10rem] py-2"
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}

export function Segmented({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <div className="segmented mt-1 flex w-full">
        {options.map((o) => (
          <label key={o.value} className="segmented-option flex-1 basis-0 text-center" title={o.label}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="min-w-0 truncate">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  error,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  error?: string
}) {
  return (
    <div className="mt-3">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="relative mt-1">
        <select
          id={id}
          className="field-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-foreground-muted" />
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
