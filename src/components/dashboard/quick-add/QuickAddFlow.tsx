import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useNavigate } from '@tanstack/react-router'
import {
  useCallback,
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
} from 'react'
import { flushSync } from 'react-dom'
import { FormAlert } from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useToast } from '~/hooks/useToast'
import { useAutoHeight } from '~/hooks/useAutoHeight'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { usePreferences } from '~/hooks/usePreferences'
import { newManualId } from '~/lib/spending/client'
import { summarizeLink } from '~/lib/spending/goal-links'
import type { Dashboard, DashboardTransaction } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { AmountStep } from './AmountStep'
import { CategoryStep } from './CategoryStep'
import { DetailsStep } from './DetailsStep'
import { GoalStep } from './GoalStep'
import { KindStep } from './KindStep'
import { LinkStep } from './LinkStep'
import type { OpenedPreset, QuickAddKind } from './quick-add-context'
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
import { ReviewStep } from './ReviewStep'
import { WhereStep } from './WhereStep'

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

/** Focuses the control a review answer asked for, else the first invalid field, else the step's own. */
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

// Keeps focus in the field on press, so a phone's keyboard stays up between steps.
const keepFocus = (event: MouseEvent) => event.preventDefault()

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** One question at a time; Enter moves on, ⌘/Ctrl+Enter adds at once when nothing's missing. */
export function QuickAddFlow({
  preset,
  dashboard,
  onDone,
  onDirty,
  onContext,
}: {
  preset: OpenedPreset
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
  // Eases height between questions, but not on phones, where the keyboard moves the sheet at the same time.
  const wide = useMediaQuery('(min-width: 640px)')
  const { box, content } = useAutoHeight(wide)

  const context = useMemo(() => flowContext(dashboard, meta?.historyFrom), [dashboard, meta?.historyFrom])
  const [answers, setAnswers] = useState(() => initialDraft(preset, context))
  const draft = withValidAccount(answers, context)
  const [step, setStep] = useState<StepId>(() => startStep(preset, initialDraft(preset, context), context))
  // The kind was answered (or came with the entry point), so the first question shows it as chosen.
  const [kindChosen, setKindChosen] = useState(Boolean(preset.kind || preset.goalId))
  // Which side the next question drifts in from.
  const [travel, setTravel] = useState<1 | -1>(1)
  // Set while changing one answer from the review sentence: Done goes straight back there.
  const [returnTo, setReturnTo] = useState<StepId | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  // Recomputed every render, so skips follow the answers ("Woolworths food" drops the category step).
  const path = pathFor(draft, context, preset)
  const dirty = isDirty(draft)
  useEffect(() => onDirty(dirty), [dirty, onDirty])

  const trail = answerTrail(draft, context, step).join(' · ')
  useLayoutEffect(() => onContext(trail), [trail, onContext])

  const update = useCallback((patch: Partial<QuickAddDraft>) => {
    setAnswers((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const touched = Object.keys(patch).map((key) => FIELD_OF[key as keyof QuickAddDraft])
      return touched.some((field) => field && current[field]) ? Object.fromEntries(Object.entries(current).filter(([field]) => !touched.includes(field as FieldKey))) : current
    })
  }, [])

  // Flushed and focused within the same tap or key press, which keeps a phone's keyboard up.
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

  // Checks this step (with any change just made), then moves on, or back to the review if editing.
  function advance(patch: Partial<QuickAddDraft> = {}) {
    const nextDraft = withValidAccount({ ...answers, ...patch }, context)
    const problems = validateStep(step, nextDraft, context)
    if (Object.keys(problems).length) return show(step, { errors: problems, patch })
    if (returnTo) {
      const failure = validateAll(nextDraft, context)
      return failure ? show(failure.step, { errors: failure.errors, patch }) : show(returnTo, { patch, returnTo: null })
    }
    show(stepAfter(step, pathFor(nextDraft, context, preset), nextDraft.kind), { patch })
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
    const nextDraft = withValidAccount({ ...answers, kind }, context)
    show(stepAfter('kind', pathFor(nextDraft, context, preset), kind), { patch: { kind }, returnTo: null })
  }

  async function saveLink(link: NonNullable<ReturnType<typeof buildLink>>) {
    const { transaction, goal } = link
    setSaving(true)
    setFormError(null)
    try {
      await linkToGoal(transaction.id, goal.id)
      track('goal_linked', { source: transaction.source ?? 'bank' })
      onDone()
      notify({
        message: summarizeLink(transaction, goal.name),
        action: { label: messages.common_undo(), onClick: () => void safely(() => unlinkFromGoal(transaction.id)) },
      })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : messages.quick_add_error_save_failed())
      setSaving(false)
    }
  }

  async function save() {
    const failure = validateAll(draft, context)
    if (failure) return show(failure.step, { errors: failure.errors, returnTo: 'review' })
    const link = buildLink(draft, context)
    if (link) return saveLink(link)
    const built = buildTransaction(draft, context)
    if (!built) return
    const transaction = { ...built, id: newManualId() }
    // The stored list is checked as a whole when it's read back, so one bad entry would hide them all.
    const wrong = invalidStepOf(transaction)
    if (wrong) {
      setFormError(messages.quick_add_error_check_answers())
      return show(wrong, { returnTo: 'review' })
    }
    setSaving(true)
    setFormError(null)
    try {
      await addTransaction(transaction)
      track('transaction_added', { transaction_type: draft.kind, has_goal: Boolean(transaction.goalId) })
      onDone()
      const goalName = [...context.savingsGoals, ...context.debtGoals].find((goal) => goal.id === transaction.goalId)?.name
      notify({
        message: summarize(transaction, goalName),
        action: { label: messages.common_undo(), onClick: () => void safely(() => removeTransaction(transaction.id)) },
      })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : messages.quick_add_error_save_failed())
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
      if (!validateAll(draft, context)) void save()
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
    // Only the period carries over: other pages' search params mean nothing on Budgets.
    void navigate({ to: '/dashboard/budgets', search: (previous) => ({ period: previous.period, create: kind }) })
  }

  const question = questionFor(step, draft, context)
  const questionId = `${ids}-question`
  const stepProps = { draft, context, errors, update, ids, question, questionId }
  const position = path.indexOf(step)
  const typed = step === 'amount' || step === 'where'
  const at = { step: position + 1, total: path.length }
  const announcement = position < 0 ? (typed ? '' : question) : typed ? messages.quick_add_announcement_position(at) : messages.quick_add_announcement({ ...at, question })

  const link = step === 'review' ? buildLink(draft, context) : null
  const noGoals = step === 'goal' && goalsFor(draft.kind, context).length === 0
  const waitsForChoice =
    step === 'kind' ||
    (step === 'category' && !categoryFor(draft, context).category) ||
    (step === 'goal' && !goalOf(draft, context)) ||
    (step === 'link' && !draft.linkAnswered && !draft.linkId)
  const readyToAdd = step !== 'review' && step !== 'kind' && !validateAll(draft, context)

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="flex min-h-0 flex-1 flex-col">
      <div ref={bodyRef} className="scroll-area min-h-0 flex-1">
        <div ref={box} className="overflow-hidden transition-[height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <div ref={content} className={`px-5 pt-3 pb-6 sm:px-6 sm:pt-4 sm:pb-7 ${step === 'kind' ? 'max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]' : ''}`}>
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
              {step === 'goal' && <GoalStep {...stepProps} dashboard={dashboard} onPick={(goalId) => advance({ goalId })} />}
              {step === 'link' && (
                <LinkStep
                  {...stepProps}
                  onPick={(transaction: DashboardTransaction) => advance({ linkId: transaction.id, linkAnswered: true })}
                  onNotThere={() => advance({ linkId: '', linkAnswered: true })}
                />
              )}
              {step === 'details' && (
                <DetailsStep {...stepProps} noteOpen={noteOpen} onOpenNote={() => show('details', { focus: 'note' })} />
              )}
              {step === 'review' && <ReviewStep {...stepProps} dashboard={dashboard} onEdit={(target, focus) => show(target, { returnTo: 'review', back: true, focus })} />}
            </div>
          </div>
        </div>
      </div>

      {/* Not on the first question: picking an answer moves on, and ×, Escape or a swipe down closes it. */}
      {step !== 'kind' && (
        // With the keyboard up, the home indicator's inset is under it: no gap above the keyboard.
        <div className="flex shrink-0 items-center gap-3 px-5 pt-2 pb-[max(1rem,calc(env(safe-area-inset-bottom)-var(--kb,0px)))] sm:px-6 sm:pb-5">
          <button type="button" onMouseDown={keepFocus} onClick={back} className="btn btn-ghost mr-auto -ml-2.5 gap-1 pr-3.5 pl-2.5 font-normal">
            {stepBefore(step, path, draft.kind) === null ? (
              messages.common_cancel()
            ) : (
              <>
                <Icon name="chevron-left" className="size-4" />
                {messages.common_back()}
              </>
            )}
          </button>
          {readyToAdd && (
            <span className="hidden text-xs text-foreground-muted pointer-fine:sm:inline">
              <ParaglideMessage
                message={isMac() ? messages.quick_add_shortcut_hint_mac : messages.quick_add_shortcut_hint_other}
                markup={{ kbd: ({ children }) => <kbd className="key">{children}</kbd> }}
              />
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
              {/* The amount is right above; the button only needs to say what it does. */}
              {saving ? (link ? messages.quick_add_link_pending() : messages.quick_add_submit_pending()) : link ? messages.quick_add_link_submit() : messages.quick_add_submit()}
            </button>
          ) : noGoals ? (
            <button type="button" data-step-focus="" onClick={() => createGoal(draft.kind === 'debt' ? 'debt' : 'save')} className="btn btn-primary px-5">
              {draft.kind === 'debt' ? messages.quick_add_create_debt() : messages.quick_add_create_goal()}
            </button>
          ) : waitsForChoice ? null : (
            <button type="submit" onMouseDown={keepFocus} aria-keyshortcuts="Enter" className="btn btn-primary px-5">
              {returnTo ? messages.common_done() : messages.common_next()}
            </button>
          )}
        </div>
      )}
    </form>
  )
}
