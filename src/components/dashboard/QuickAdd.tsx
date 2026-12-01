import { useNavigate } from '@tanstack/react-router'
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import Dialog from '~/components/ui/Dialog'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatMoney, parseRandsToCents } from '~/lib/money'
import { usePreferences } from '~/lib/preferences'
import { newManualId } from '~/lib/spending/client'
import { summarizeLink } from '~/lib/spending/goal-links'
import type { Dashboard, DashboardTransaction } from '~/lib/spending/insights'
import { QuickAddContext, type QuickAddKind, type QuickAddPreset } from './quick-add-context'
import {
  answerTrail,
  buildLink,
  buildTransaction,
  categoryFor,
  flowContext,
  goalOf,
  goalsFor,
  initialDraft,
  invalidStepOf,
  isDirty,
  pathFor,
  questionFor,
  startStep,
  stepAfter,
  stepBefore,
  summarize,
  validateAll,
  validateStep,
  withValidAccount,
  type FieldErrors,
  type FieldKey,
  type QuickAddDraft,
  type StepId,
} from './quick-add-flow'
import { AmountStep, CategoryStep, DetailsStep, GoalStep, KindStep, LinkStep, ReviewStep, WhereStep } from './QuickAddSteps'

export type { QuickAddKind, QuickAddPreset } from './quick-add-context'
// These two used to live here; Plan.tsx and the profile page still import them from this module.
export { Segmented } from '~/components/ui/Segmented'
export { SelectField } from '~/components/ui/SelectField'

type Opened = QuickAddPreset & { nonce: number; /** Opened with the N key: no need to teach it. */ viaKey?: boolean }

/**
 * Owns the "Add a transaction" dialog for the dashboard. Open it from any
 * button with useQuickAdd(), or press N anywhere outside a text field.
 */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<Opened | null>(null)
  const [dirty, setDirty] = useState(false)
  /** The answers so far, as the dialog's quiet context line ("Spent · R 250,00"). */
  const [context, setContext] = useState('')
  const { dashboard } = useSpending()
  const { shortcuts } = usePreferences()
  const ready = dashboard !== null

  const open = useCallback((next: QuickAddPreset, viaKey: boolean) => {
    setDirty(false)
    setContext('')
    setPreset({ ...next, nonce: Date.now(), viaKey })
  }, [])
  const openQuickAdd = useCallback((next: QuickAddPreset = {}) => open(next, false), [open])
  const close = useCallback(() => setPreset(null), [])

  // Single-key shortcut (WCAG 2.1.4): off-switch in Profile › Preferences, ignored while typing or loading.
  useEffect(() => {
    if (!shortcuts || !ready) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return
      // The target is normally an element, but a key event can come from the document or window itself.
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [role="combobox"], [contenteditable="true"], dialog')) return
      event.preventDefault()
      open({}, true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, shortcuts, ready])

  const value = useMemo(() => ({ openQuickAdd }), [openQuickAdd])

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      {/* The question is the heading; the title is only a quiet line, replaced by the answers once there are some. */}
      <Dialog
        open={preset !== null && ready}
        onClose={close}
        dirty={dirty}
        title="Add a transaction"
        size="md"
        sheet="full"
        quiet
        context={context || undefined}
      >
        {preset && dashboard && (
          <QuickAddFlow key={preset.nonce} preset={preset} dashboard={dashboard} onDone={close} onDirty={setDirty} onContext={setContext} />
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

/** Which errors an answer clears when it changes. */
const FIELD_OF: Partial<Record<keyof QuickAddDraft, FieldKey>> = {
  amountText: 'amount',
  merchant: 'merchant',
  pickedCategory: 'category',
  goalId: 'goal',
  linkId: 'link',
  linkAnswered: 'link',
  date: 'date',
  accountId: 'account',
  note: 'note',
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Focus, in order: the control a review answer asked for, the first field
 * with a problem, or the step's own first control. A wrapper (a radio group)
 * hands focus to its checked option.
 */
function focusIn(root: HTMLElement | null, key?: string) {
  if (!root) return
  const target =
    (key ? root.querySelector<HTMLElement>(`[data-focus-key="${key}"]`) : null) ??
    root.querySelector<HTMLElement>('[aria-invalid="true"]') ??
    root.querySelector<HTMLElement>('[data-step-focus]')
  // A question heading opts in with tabindex="-1"; anything else that isn't a control is a wrapper.
  const focusable =
    !target || target.matches(FOCUSABLE) || target.hasAttribute('tabindex')
      ? target
      : (target.querySelector<HTMLElement>('input:checked') ?? target.querySelector<HTMLElement>(FOCUSABLE))
  focusable?.focus()
}

/** Pressing a footer button mustn't take focus from the field (it would drop a phone's keyboard between steps). */
const keepFocus = (event: MouseEvent) => event.preventDefault()

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/**
 * The panel's height follows the step it shows, easing from one to the next
 * instead of jumping (straight away with reduced motion). Measured outside
 * React, so it never re-renders the flow. Off on phones, where the sheet is
 * full height and its body scrolls.
 */
function useAutoHeight(enabled: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const outer = box.current
    const inner = content.current
    if (!outer || !inner) return
    if (!enabled) {
      outer.style.height = ''
      return
    }
    let first = true
    const fit = () => {
      const height = `${inner.offsetHeight}px`
      if (outer.style.height === height) return
      if (first) {
        // The first size isn't a change: no easing as the dialog opens.
        outer.style.transition = 'none'
        outer.style.height = height
        void outer.offsetHeight
        outer.style.transition = ''
        first = false
      } else {
        outer.style.height = height
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(inner)
    return () => {
      observer.disconnect()
      outer.style.height = ''
    }
  }, [enabled])
  return { box, content }
}

/**
 * Adding a transaction as a short conversation: one question at a time, the
 * obvious ones skipped (see pathFor), and a sentence to confirm at the end.
 * Saved and debt first ask whether the money is already in the transactions,
 * and link it rather than count it twice. Enter moves on; ⌘/Ctrl+Enter adds
 * straight away once nothing's missing.
 */
function QuickAddFlow({
  preset,
  dashboard: d,
  onDone,
  onDirty,
  onContext,
}: {
  preset: Opened
  dashboard: Dashboard
  onDone: () => void
  onDirty: (dirty: boolean) => void
  onContext: (context: string) => void
}) {
  const { meta, addTransaction, removeTransaction, linkToGoal, unlinkFromGoal } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const navigate = useNavigate()
  const { shortcuts } = usePreferences()
  const ids = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const wide = useMediaQuery('(min-width: 640px)')
  const { box, content } = useAutoHeight(wide)

  const ctx = useMemo(() => flowContext(d, meta?.historyFrom), [d, meta?.historyFrom])
  const [answers, setAnswers] = useState(() => initialDraft(preset, ctx))
  const draft = withValidAccount(answers, ctx)
  const [step, setStep] = useState<StepId>(() => startStep(preset, initialDraft(preset, ctx), ctx))
  /** The kind was answered (or came with the entry point), so the first question shows it as chosen. */
  const [kindChosen, setKindChosen] = useState(Boolean(preset.kind || preset.goalId))
  /** 1 moving forward, -1 going back: which side the next question drifts in from. */
  const [travel, setTravel] = useState<1 | -1>(1)
  /** Set while changing one answer from the review sentence: Done goes straight back there. */
  const [returnTo, setReturnTo] = useState<StepId | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  // Recomputed every render, so skips follow the answers: typing "Woolworths food" drops the category question.
  const path = pathFor(draft, ctx, preset)
  const dirty = isDirty(draft)
  useEffect(() => onDirty(dirty), [dirty, onDirty])

  // Where they are, as their own answers so far, in the dialog's context line instead of a progress bar.
  const trail = answerTrail(draft, ctx, step).join(' · ')
  useLayoutEffect(() => onContext(trail), [trail, onContext])

  const update = useCallback((patch: Partial<QuickAddDraft>) => {
    setAnswers((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const touched = Object.keys(patch).map((key) => FIELD_OF[key as keyof QuickAddDraft])
      return touched.some((field) => field && current[field]) ? Object.fromEntries(Object.entries(current).filter(([field]) => !touched.includes(field as FieldKey))) : current
    })
  }, [])

  /**
   * Move to a step. The render is flushed and focus placed inside the same tap
   * or key press, which is what keeps a phone's keyboard up from one typed
   * answer to the next.
   */
  function show(
    next: StepId,
    options: { back?: boolean; returnTo?: StepId | null; errors?: FieldErrors; focus?: string; patch?: Partial<QuickAddDraft> } = {},
  ) {
    flushSync(() => {
      if (options.patch) setAnswers((current) => ({ ...current, ...options.patch }))
      setStep(next)
      setTravel(options.back ? -1 : 1)
      setErrors(options.errors ?? {})
      if (options.returnTo !== undefined) setReturnTo(options.returnTo)
      if (options.focus === 'note') setNoteOpen(true)
    })
    if (next !== step) bodyRef.current?.scrollTo({ top: 0 })
    focusIn(formRef.current, options.focus)
  }

  /** Check this step's answers (with any change just made) and move on, or back to the review when editing from it. */
  function advance(patch: Partial<QuickAddDraft> = {}) {
    const nextDraft = withValidAccount({ ...answers, ...patch }, ctx)
    const problems = validateStep(step, nextDraft, ctx)
    if (Object.keys(problems).length) return show(step, { errors: problems, patch })
    if (returnTo) {
      const failure = validateAll(nextDraft, ctx)
      return failure ? show(failure.step, { errors: failure.errors, patch }) : show(returnTo, { patch, returnTo: null })
    }
    show(stepAfter(step, pathFor(nextDraft, ctx, preset), nextDraft.kind), { patch })
  }

  function back() {
    const previous = stepBefore(step, path, draft.kind)
    if (!previous) return onDone()
    show(previous, { back: true, returnTo: null })
  }

  function pickKind(kind: QuickAddKind) {
    setKindChosen(true)
    if (returnTo && kind === draft.kind) return show(returnTo, { returnTo: null })
    // A different kind asks different questions, so walk them rather than jumping back to the review.
    const nextDraft = withValidAccount({ ...answers, kind }, ctx)
    show(stepAfter('kind', pathFor(nextDraft, ctx, preset), kind), { patch: { kind }, returnTo: null })
  }

  /** Count the picked transaction towards the goal: a link, not a new transaction. */
  async function saveLink(link: NonNullable<ReturnType<typeof buildLink>>) {
    const { transaction: t, goal } = link
    setSaving(true)
    setFormError(null)
    try {
      await linkToGoal(t.id, goal.id)
      track('goal_linked', { source: t.source ?? 'bank' })
      onDone()
      notify({
        message: summarizeLink(t, goal.name),
        action: { label: 'Undo', onClick: () => void safely(() => unlinkFromGoal(t.id)) },
      })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'That didn’t save. Please try again.')
      setSaving(false)
    }
  }

  async function save() {
    const failure = validateAll(draft, ctx)
    if (failure) return show(failure.step, { errors: failure.errors, returnTo: 'review' })
    const link = buildLink(draft, ctx)
    if (link) return saveLink(link)
    const built = buildTransaction(draft, ctx)
    if (!built) return
    const transaction = { ...built, id: newManualId() }
    // The stored list is checked as a whole when it's read back, so one bad entry would hide them all.
    const wrong = invalidStepOf(transaction)
    if (wrong) {
      setFormError('Something here can’t be saved as it is. Please check it.')
      return show(wrong, { returnTo: 'review' })
    }
    setSaving(true)
    setFormError(null)
    try {
      await addTransaction(transaction)
      track('transaction_added', { transaction_type: draft.kind, has_goal: Boolean(transaction.goalId) })
      onDone()
      const goalName = [...ctx.savingsGoals, ...ctx.debtGoals].find((g) => g.id === transaction.goalId)?.name
      notify({
        message: summarize(transaction, goalName),
        action: { label: 'Undo', onClick: () => void safely(() => removeTransaction(transaction.id)) },
      })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'That didn’t save. Please try again.')
      setSaving(false)
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (step === 'review') void save()
    else advance()
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Enter' || event.altKey || event.shiftKey || saving) return
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault()
      // The quick path: add now when nothing's missing, otherwise just move on.
      if (!validateAll(draft, ctx)) void save()
      else if (step !== 'review') advance()
      return
    }
    // Enter on an option that's already an answer (Today, a radio) moves on, like Enter in a text field.
    const target = event.target as HTMLElement
    if (target.matches('input[type="radio"], [data-enter-submits]')) {
      event.preventDefault()
      event.currentTarget.requestSubmit()
    }
  }

  function createGoal(kind: 'save' | 'debt') {
    onDone()
    // Only the period carries over: another page's own search (Profile's ?view=, Transactions' filters) means nothing there.
    void navigate({ to: '/dashboard/budgets', search: (prev) => ({ period: prev.period, create: kind }) })
  }

  const question = questionFor(step, draft, ctx)
  const questionId = `${ids}-question`
  const stepProps = { draft, ctx, errors, update, ids, question, questionId }
  const position = path.indexOf(step)
  const typed = step === 'amount' || step === 'where'
  const announcement = `${position >= 0 ? `Step ${position + 1} of ${path.length}. ` : ''}${typed ? '' : question}`

  const link = step === 'review' ? buildLink(draft, ctx) : null
  const amount = parseRandsToCents(draft.amountText)
  const noGoals = step === 'goal' && goalsFor(draft.kind, ctx).length === 0
  const waitsForChoice =
    step === 'kind' ||
    (step === 'category' && !categoryFor(draft, ctx).category) ||
    (step === 'goal' && !goalOf(draft, ctx)) ||
    (step === 'link' && !draft.linkAnswered && !draft.linkId)
  const readyToAdd = step !== 'review' && step !== 'kind' && !validateAll(draft, ctx)

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="flex min-h-0 flex-1 flex-col">
      <div ref={bodyRef} className="scroll-area min-h-0 flex-1">
        <div ref={box} className="overflow-hidden transition-[height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <div ref={content} className="px-5 pt-3 pb-6 sm:px-6 sm:pt-4 sm:pb-7">
            <FormAlert message={formError} />
            <p className="sr-only" aria-live="polite">
              {announcement}
            </p>
            <div key={step} className="animate-step-in" style={{ '--step-dir': travel } as CSSProperties}>
              {step === 'kind' && (
                <KindStep {...stepProps} chosen={kindChosen ? draft.kind : null} tip={shortcuts && !preset.viaKey} onPick={pickKind} />
              )}
              {step === 'amount' && <AmountStep {...stepProps} />}
              {step === 'where' && <WhereStep {...stepProps} />}
              {step === 'category' && <CategoryStep {...stepProps} onPick={(category) => advance({ pickedCategory: category, pickReason: null })} />}
              {step === 'goal' && <GoalStep {...stepProps} dashboard={d} onPick={(goalId) => advance({ goalId })} />}
              {step === 'link' && (
                <LinkStep
                  {...stepProps}
                  onPick={(t: DashboardTransaction) => advance({ linkId: t.id, linkAnswered: true })}
                  onNotThere={() => advance({ linkId: '', linkAnswered: true })}
                />
              )}
              {step === 'details' && (
                <DetailsStep {...stepProps} noteOpen={noteOpen} onOpenNote={() => show('details', { focus: 'note' })} />
              )}
              {step === 'review' && <ReviewStep {...stepProps} dashboard={d} onEdit={(target, focus) => show(target, { returnTo: 'review', back: true, focus })} />}
            </div>
          </div>
        </div>
      </div>

      {/* Quiet: no rule above it, Back on the left and the one way on at the right. */}
      <div className="flex shrink-0 items-center gap-3 px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
        <button type="button" onMouseDown={keepFocus} onClick={back} className="btn btn-ghost mr-auto -ml-2.5 gap-1 pr-3.5 pl-2.5 font-normal">
          {step === 'kind' || stepBefore(step, path, draft.kind) === null ? (
            'Cancel'
          ) : (
            <>
              <Icon name="chevron-left" className="size-4" />
              Back
            </>
          )}
        </button>
        {readyToAdd && (
          <span className="hidden text-xs text-foreground-muted pointer-fine:sm:inline">
            <kbd className="key">{isMac() ? '⌘' : 'Ctrl'}</kbd> <kbd className="key">Enter</kbd> adds it now
          </span>
        )}
        {step === 'review' ? (
          <button
            type="submit"
            data-step-focus=""
            disabled={saving}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            className="btn btn-primary px-5"
          >
            {saving ? (link ? 'Counting…' : 'Adding…') : link ? 'Count it' : amount ? `Add ${formatMoney(amount)}` : 'Add'}
          </button>
        ) : noGoals ? (
          <button type="button" data-step-focus="" onClick={() => createGoal(draft.kind === 'debt' ? 'debt' : 'save')} className="btn btn-primary px-5">
            {draft.kind === 'debt' ? 'Add a debt to pay off' : 'Create a savings goal'}
          </button>
        ) : waitsForChoice ? null : (
          <button type="submit" onMouseDown={keepFocus} aria-keyshortcuts="Enter" className="btn btn-primary px-5">
            {returnTo ? 'Done' : 'Next'}
          </button>
        )}
      </div>
    </form>
  )
}
