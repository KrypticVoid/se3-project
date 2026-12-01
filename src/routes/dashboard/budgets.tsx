import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { EmptyState } from '~/components/dashboard/parts'
import { BudgetDialog, GoalDialog, suggestedBudgets, SuggestDialog } from '~/components/dashboard/Plan'
import { BudgetDetail, GoalDetail } from '~/components/dashboard/plan/PlanDetail'
import { PlanList, type PlanItem, type PlanView } from '~/components/dashboard/plan/PlanList'
import { useQuickAdd } from '~/components/dashboard/QuickAdd'
import { Icon } from '~/components/ui/Icon'
import { TabList } from '~/components/ui/Tabs'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useCompact } from '~/hooks/useMediaQuery'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { budgetName, type Dashboard } from '~/lib/spending/insights'
import { budgetGroups, budgetWords, firstOf, goalGroups, goalSentence, goalWords, planSentence, type PlanGroup, type Sentence } from '~/lib/spending/plan-words'
import type { Budget, Goal } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/budgets')({
  head: () => ({ meta: [{ title: 'Budgets & goals · ORORA' }] }),
  validateSearch: z.object({
    // Opens the matching form (the add dialog's "Create a savings goal", the chart's "start a goal").
    create: z.enum(['budget', 'save', 'debt']).optional().catch(undefined),
    view: z.enum(['budgets', 'goals']).optional().catch(undefined),
    // The budget or goal in the detail (the overview's goals link to theirs). A stale one falls back quietly.
    id: z.string().max(48).optional().catch(undefined),
  }),
  component: PlanPage,
})

type BudgetEditor = { budget?: Budget } | null
type GoalEditor = { goal?: Goal; kind?: 'save' | 'debt' } | null

const quietButton = 'btn btn-ghost min-h-8 px-2 text-sm whitespace-nowrap'

/** The list's rows, in the words the page uses everywhere. */
function budgetItems(d: Dashboard): PlanGroup<PlanItem>[] {
  return budgetGroups(d.budgets.rows).map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const w = budgetWords(r)
      return { id: r.id, name: r.name, word: w.word, tone: w.tone, chip: r.category ?? 'flag' }
    }),
  }))
}

function goalItems(d: Dashboard): PlanGroup<PlanItem>[] {
  return goalGroups(d.goals, d.asOf).map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const w = goalWords(r, d.asOf)
      return { id: r.goal.id, name: r.goal.name, word: w.word, tone: w.tone, chip: r.goal.kind === 'save' ? 'savings' : 'debt' }
    }),
  }))
}

/** The verdict above the list, in the page's display type, with at most one quieter line. */
function Verdict({ sentence }: { sentence: Sentence }) {
  return (
    <div className="mt-4 shrink-0 lg:mt-7 lg:short:mt-4">
      <p className="font-display text-[1.25rem] leading-snug font-normal text-ink lg:text-[1.375rem] lg:short:text-[1.1875rem]">{sentence.text}</p>
      {sentence.note && <p className="mt-1.5 text-sm text-foreground-secondary">{sentence.note}</p>}
    </div>
  )
}

/**
 * Budgets & goals, one story at a time. Large screens: a list on the left
 * (Budgets or Goals, the month's verdict in one sentence, then rows of plain
 * words grouped by what needs a look) and, beside it on one frosted panel, the
 * one picked: its figure, a sentence and a single picture (a pace chart for a
 * budget, a course in time for a goal). Phones: the list, then a tap opens the
 * detail as a page of its own, with "‹ All budgets" and Back to return.
 * Which one is open lives in the URL (?view=goals&id=…), so links and Back work.
 */
function PlanPage() {
  const d = useDashboard()
  const { changeBudgets, changeGoals } = useSpending()
  const { openQuickAdd } = useQuickAdd()
  const { notify } = useToast()
  const safely = useSafeAction()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  const wide = !useCompact()
  const headingRef = useRef<HTMLHeadingElement>(null)
  // The history entry a phone detail was opened from, so "‹ All budgets" can step back to it (keeping its scroll).
  const openedFrom = useRef<number | null>(null)

  const [budgetEditor, setBudgetEditor] = useState<BudgetEditor>(null)
  const [goalEditor, setGoalEditor] = useState<GoalEditor>(null)
  const [suggesting, setSuggesting] = useState(false)

  // ?create=… opens a form, including when this page is already showing (e.g. from the add dialog).
  useEffect(() => {
    if (!search.create) return
    const create = search.create
    if (create === 'budget') setBudgetEditor({})
    else setGoalEditor({ kind: create })
    void navigate({ search: (prev) => ({ ...prev, create: undefined, view: create === 'budget' ? 'budgets' : 'goals' }), replace: true })
  }, [search.create, navigate])

  // An id with no view (an older link) finds its own list.
  const view: PlanView = search.view ?? (search.id && d.goals.some((g) => g.goal.id === search.id) ? 'goals' : 'budgets')
  const budgets = budgetItems(d)
  const goals = goalItems(d)
  const pickedBudget = view === 'budgets' ? d.budgets.rows.find((r) => r.id === search.id) : undefined
  const pickedGoal = view === 'goals' ? d.goals.find((g) => g.goal.id === search.id) : undefined
  // Nothing picked, or a stale id (deleted, undone elsewhere): the first that needs attention, never an empty panel.
  const shownBudget = pickedBudget ?? d.budgets.rows.find((r) => r.id === firstOf(budgets)?.id)
  const shownGoal = pickedGoal ?? d.goals.find((g) => g.goal.id === firstOf(goals)?.id)
  const phoneDetail = !wide && Boolean(view === 'budgets' ? pickedBudget : pickedGoal)
  const suggestions = suggestedBudgets(d)
  const empty = view === 'budgets' ? d.budgets.rows.length === 0 : d.goals.length === 0

  // A phone opening a detail starts reading at its name.
  useEffect(() => {
    if (phoneDetail) headingRef.current?.focus({ preventScroll: true })
  }, [phoneDetail, search.id])

  const historyIndex = () => router.state.location.state.__TSR_index
  const showView = (next: PlanView) => void navigate({ search: (prev) => ({ ...prev, view: next, id: undefined }), replace: true })

  async function addSuggested(items: Budget[]) {
    await changeBudgets({ op: 'upsert', items })
    const added = items.map((b) => b.id)
    notify({
      message: added.length === 1 ? 'Added 1 budget from your averages' : `Added ${added.length} budgets from your averages`,
      // Undo removes just these, keeping any other edits made meanwhile.
      action: { label: 'Undo', onClick: () => void safely(() => changeBudgets({ op: 'remove', ids: added })) },
    })
  }

  async function saveBudget(budget: Budget) {
    await changeBudgets({ op: 'upsert', items: [budget] })
    // A new one becomes the one shown beside the list.
    if (wide && !budgetEditor?.budget) void navigate({ search: (prev) => ({ ...prev, view: 'budgets', id: budget.id }), replace: true })
  }

  async function saveGoal(goal: Goal) {
    await changeGoals({ op: 'upsert', items: [goal] })
    if (wide && !goalEditor?.goal) void navigate({ search: (prev) => ({ ...prev, view: 'goals', id: goal.id }), replace: true })
  }

  async function deleteBudget(budget: Budget) {
    await changeBudgets({ op: 'remove', ids: [budget.id] })
    notify({
      message: `Deleted the ${budgetName(budget)} budget`,
      action: { label: 'Undo', onClick: () => void safely(() => changeBudgets({ op: 'upsert', items: [budget] })) },
    })
  }

  async function deleteGoal(goal: Goal) {
    await changeGoals({ op: 'remove', ids: [goal.id] })
    notify({
      message: `Deleted the ${goal.name} goal`,
      action: { label: 'Undo', onClick: () => void safely(() => changeGoals({ op: 'upsert', items: [goal] })) },
    })
  }

  const moveGoal = (goal: Goal) => openQuickAdd({ kind: goal.kind === 'save' ? 'saved' : 'debt', goalId: goal.id, direction: 'toward' })
  const newThing = () => (view === 'budgets' ? setBudgetEditor({}) : setGoalEditor({}))

  const emptyState =
    view === 'budgets' ? (
      <EmptyState
        illustration="jar"
        title="No budgets yet"
        action={
          suggestions.length > 0 ? (
            <button type="button" onClick={() => setSuggesting(true)} className="btn btn-secondary px-4 text-sm">
              <Icon name="sparkle" className="size-4" />
              Budget from my averages
            </button>
          ) : (
            <button type="button" onClick={() => setBudgetEditor({})} className="btn btn-secondary px-4 text-sm">
              <Icon name="plus" className="size-4" />
              New budget
            </button>
          )
        }
      >
        {suggestions.length > 0 ? (
          <>
            Start from what you usually spend, or{' '}
            <button type="button" onClick={() => setBudgetEditor({})} className="inline-action text-accent-text underline-offset-2 hover:underline">
              set one yourself
            </button>
            .
          </>
        ) : (
          'A monthly limit for a category, or one for something specific, like a trip.'
        )}
      </EmptyState>
    ) : (
      <EmptyState
        illustration="goal"
        title="No goals yet"
        action={
          <button type="button" onClick={() => setGoalEditor({})} className="btn btn-secondary px-4 text-sm">
            <Icon name="plus" className="size-4" />
            New goal
          </button>
        }
      >
        Money you add moves it along: savings fill it up, payments bring a debt down.
      </EmptyState>
    )

  const detail = (compact: boolean): ReactNode =>
    view === 'budgets' ? (
      shownBudget && (
        <BudgetDetail
          key={shownBudget.id}
          row={shownBudget}
          compact={compact}
          titleId="plan-detail-title"
          headingRef={headingRef}
          onEdit={() => setBudgetEditor({ budget: shownBudget.budget })}
        />
      )
    ) : (
      shownGoal && (
        <GoalDetail
          key={shownGoal.goal.id}
          row={shownGoal}
          asOf={d.asOf}
          titleId="plan-detail-title"
          headingRef={headingRef}
          onEdit={() => setGoalEditor({ goal: shownGoal.goal })}
          onMove={() => moveGoal(shownGoal.goal)}
        />
      )
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Large screens: the list and the detail are one row, as tall as the page allows, up to 48rem on a very tall screen. */}
      <div className="flex min-h-0 flex-1 flex-col px-5 pb-6 sm:px-7 lg:grid lg:max-h-[calc(48rem+1.5rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-10 lg:overflow-hidden lg:px-10 lg:pb-6 lg:short:pb-4 xl:gap-x-14">
        {phoneDetail ? (
          <section aria-labelledby="plan-detail-title" className="flex flex-col">
            <Link
              to="/dashboard/budgets"
              search={(prev) => ({ ...prev, view, id: undefined })}
              replace
              onClick={(event) => {
                // Opened from the list just now: step back to it, so Back and this agree and its place is kept.
                if (openedFrom.current !== null && openedFrom.current === historyIndex() - 1) {
                  event.preventDefault()
                  router.history.back()
                }
              }}
              className="-ml-2 mb-3 inline-flex min-h-11 items-center gap-1 self-start rounded-control px-2 text-sm text-foreground-secondary hover:text-ink"
            >
              <Icon name="chevron-left" className="size-4" />
              {view === 'budgets' ? 'All budgets' : 'All goals'}
            </Link>
            {detail(true)}
          </section>
        ) : (
          <div className="flex min-w-0 flex-col lg:min-h-0">
            <div className="flex min-h-9 shrink-0 items-center justify-between gap-3">
              <TabList
                idPrefix="plan"
                panelId="plan-panel"
                label="Budgets or goals"
                variant={wide ? 'pill' : 'segmented'}
                className={wide ? '' : 'w-full'}
                value={view}
                onChange={showView}
                tabs={[
                  { id: 'budgets', label: 'Budgets' },
                  { id: 'goals', label: 'Goals' },
                ]}
              />
              {/* An empty list's own invitation is the one call to act. */}
              {wide && !empty && (
                <button type="button" onClick={newThing} className={`${quietButton} -mr-2`}>
                  <Icon name="plus" className="size-4" />
                  {view === 'budgets' ? 'New budget' : 'New goal'}
                </button>
              )}
            </div>

            <div id="plan-panel" role="tabpanel" aria-labelledby={`plan-tab-${view}`} className="flex min-h-0 flex-1 flex-col">
              <Verdict sentence={view === 'budgets' ? planSentence(d) : goalSentence(d.goals, d.asOf)} />

              {empty ? (
                !wide && <div className="mt-4">{emptyState}</div>
              ) : (
                // Large screens: scrolls inside itself, fading out at the foot while there's more below.
                <div className="mt-4 lg:relative lg:-mx-3 lg:overflow-y-auto lg:overscroll-contain lg:mt-6 lg:min-h-0 lg:flex-initial lg:px-3 lg:pb-4 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)] lg:short:mt-4">
                  <PlanList
                    view={view}
                    groups={view === 'budgets' ? budgets : goals}
                    selectedId={view === 'budgets' ? shownBudget?.id : shownGoal?.goal.id}
                    compact={!wide}
                    label={view === 'budgets' ? 'Budgets' : 'Goals'}
                    onOpen={() => {
                      if (!wide) openedFrom.current = historyIndex()
                    }}
                  />
                </div>
              )}

              {!empty && (
                <div className="mt-2 flex shrink-0 flex-wrap items-center gap-x-2">
                  {!wide && (
                    <button type="button" onClick={newThing} className={`${quietButton} -ml-2`}>
                      <Icon name="plus" className="size-4" />
                      {view === 'budgets' ? 'New budget' : 'New goal'}
                    </button>
                  )}
                  {view === 'budgets' && suggestions.length > 0 && (
                    <button type="button" onClick={() => setSuggesting(true)} className={`${quietButton} ${wide ? '-ml-2' : ''}`}>
                      <Icon name="sparkle" className="size-4" />
                      Suggest from my averages
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {wide && (
          <section
            aria-labelledby={empty ? undefined : 'plan-detail-title'}
            aria-label={empty ? (view === 'budgets' ? 'No budgets yet' : 'No goals yet') : undefined}
            // As tall as the list beside it (the whole row): a budget's chart takes up the height, a goal's
            // course sits in the middle of it, and an empty state puts its sketch in the middle.
            className="glass flex min-h-0 min-w-0 flex-col px-7 py-6 lg:short:px-6 lg:short:py-4"
          >
            {empty ? <div className="m-auto">{emptyState}</div> : detail(false)}
          </section>
        )}
      </div>

      <BudgetDialog
        open={budgetEditor !== null}
        initial={budgetEditor?.budget}
        dashboard={d}
        onClose={() => setBudgetEditor(null)}
        onSave={saveBudget}
        onDelete={deleteBudget}
        onEditOther={(budget) => setBudgetEditor({ budget })}
      />
      <GoalDialog
        open={goalEditor !== null}
        initial={goalEditor?.goal}
        kind={goalEditor?.kind}
        dashboard={d}
        onClose={() => setGoalEditor(null)}
        onSave={saveGoal}
        onDelete={deleteGoal}
      />
      <SuggestDialog open={suggesting} dashboard={d} onClose={() => setSuggesting(false)} onAdd={addSuggested} />
    </div>
  )
}
