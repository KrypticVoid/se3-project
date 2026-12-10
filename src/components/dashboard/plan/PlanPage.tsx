import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { getRouteApi, Link, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EmptyState } from '~/components/ui/EmptyState'
import { Icon } from '~/components/ui/Icon'
import { TabList } from '~/components/ui/TabList'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useToast } from '~/hooks/useToast'
import { useCompact } from '~/hooks/useCompact'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import { useDashboard } from '~/hooks/useDashboard'
import { useSpending } from '~/hooks/useSpending'
import { budgetName } from '~/lib/spending/insights'
import { firstOf, goalSentence, planSentence } from '~/lib/spending/plan-words'
import type { Budget, Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { BudgetDetail } from './BudgetDetail'
import { BudgetDialog } from './BudgetDialog'
import { GoalDetail } from './GoalDetail'
import { GoalDialog } from './GoalDialog'
import { suggestedBudgets } from './plan-forms'
import { budgetItems, goalItems, type PlanView } from './plan-items'
import { PlanList } from './PlanList'
import { SuggestDialog } from './SuggestDialog'
import { Verdict } from './Verdict'

const routeApi = getRouteApi('/dashboard/budgets')

type BudgetEditor = { budget?: Budget } | null
type GoalEditor = { goal?: Goal; kind?: 'save' | 'debt' } | null

const QUIET_BUTTON = 'btn btn-ghost min-h-8 px-2 text-sm whitespace-nowrap'

/** Large screens: the list beside the picked one's detail. Phones open a detail as its own page. */
export function PlanPage() {
  const dashboard = useDashboard()
  const { changeBudgets, changeGoals, restoreGoal } = useSpending()
  const { openQuickAdd } = useQuickAdd()
  const { notify } = useToast()
  const safely = useSafeAction()
  const search = routeApi.useSearch()
  const navigate = routeApi.useNavigate()
  const router = useRouter()
  const wide = !useCompact()
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Where a phone detail came from, so "‹ All budgets" can step back to it, keeping its scroll.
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
    void navigate({ search: (previous) => ({ ...previous, create: undefined, view: create === 'budget' ? 'budgets' : 'goals' }), replace: true })
  }, [search.create, navigate])

  // An id with no view (an older link) finds its own list.
  const view: PlanView = search.view ?? (search.id && dashboard.goals.some((goal) => goal.goal.id === search.id) ? 'goals' : 'budgets')
  const budgets = budgetItems(dashboard)
  const goals = goalItems(dashboard)
  const pickedBudget = view === 'budgets' ? dashboard.budgets.rows.find((budget) => budget.id === search.id) : undefined
  const pickedGoal = view === 'goals' ? dashboard.goals.find((goal) => goal.goal.id === search.id) : undefined
  // Nothing picked, or a stale id: the first that needs attention, never an empty panel.
  const shownBudget = pickedBudget ?? dashboard.budgets.rows.find((budget) => budget.id === firstOf(budgets)?.id)
  const shownGoal = pickedGoal ?? dashboard.goals.find((goal) => goal.goal.id === firstOf(goals)?.id)
  const phoneDetail = !wide && Boolean(view === 'budgets' ? pickedBudget : pickedGoal)
  const suggestions = suggestedBudgets(dashboard)
  const empty = view === 'budgets' ? dashboard.budgets.rows.length === 0 : dashboard.goals.length === 0

  // A phone opening a detail starts reading at its name.
  useEffect(() => {
    if (phoneDetail) headingRef.current?.focus({ preventScroll: true })
  }, [phoneDetail, search.id])

  const historyIndex = () => router.state.location.state.__TSR_index
  const showView = (next: PlanView) => void navigate({ search: (previous) => ({ ...previous, view: next, id: undefined }), replace: true })

  async function addSuggested(items: Budget[]) {
    await changeBudgets({ op: 'upsert', items })
    const added = items.map((budget) => budget.id)
    notify({
      message: messages.plan_toast_suggested_added({ count: added.length }),
      // Undo removes just these, keeping any other edits made meanwhile.
      action: { label: messages.common_undo(), onClick: () => void safely(() => changeBudgets({ op: 'remove', ids: added })) },
    })
  }

  async function saveBudget(budget: Budget) {
    await changeBudgets({ op: 'upsert', items: [budget] })
    // A new one becomes the one shown beside the list.
    if (wide && !budgetEditor?.budget) void navigate({ search: (previous) => ({ ...previous, view: 'budgets', id: budget.id }), replace: true })
  }

  async function saveGoal(goal: Goal) {
    await changeGoals({ op: 'upsert', items: [goal] })
    if (wide && !goalEditor?.goal) void navigate({ search: (previous) => ({ ...previous, view: 'goals', id: goal.id }), replace: true })
  }

  async function deleteBudget(budget: Budget) {
    await changeBudgets({ op: 'remove', ids: [budget.id] })
    notify({
      message: messages.plan_toast_budget_deleted({ name: budgetName(budget) }),
      action: { label: messages.common_undo(), onClick: () => void safely(() => changeBudgets({ op: 'upsert', items: [budget] })) },
    })
  }

  async function deleteGoal(goal: Goal) {
    // Deleting drops the goal's links too, so Undo needs them.
    const links = dashboard.goalLinks
    await changeGoals({ op: 'remove', ids: [goal.id] })
    notify({
      message: messages.plan_toast_goal_deleted({ name: goal.name }),
      action: { label: messages.common_undo(), onClick: () => void safely(() => restoreGoal(goal, links)) },
    })
  }

  const moveGoal = (goal: Goal) => openQuickAdd({ kind: goal.kind === 'save' ? 'saved' : 'debt', goalId: goal.id, direction: 'toward' })
  const newThing = () => (view === 'budgets' ? setBudgetEditor({}) : setGoalEditor({}))

  const emptyState =
    view === 'budgets' ? (
      <EmptyState
        illustration="jar"
        title={messages.plan_budgets_empty_title()}
        action={
          suggestions.length > 0 ? (
            <button type="button" onClick={() => setSuggesting(true)} className="btn btn-primary px-4 text-sm">
              <Icon name="sparkle" className="size-4" />
              {messages.plan_budgets_suggest_start()}
            </button>
          ) : (
            <button type="button" onClick={() => setBudgetEditor({})} className="btn btn-primary px-4 text-sm">
              <Icon name="plus" className="size-4" />
              {messages.plan_budget_new()}
            </button>
          )
        }
      >
        {suggestions.length > 0 ? (
          <ParaglideMessage
            message={messages.plan_budgets_empty_body_suggest}
            markup={{
              action: ({ children }) => (
                <button type="button" onClick={() => setBudgetEditor({})} className="inline-action text-accent-text underline-offset-2 hover:underline">
                  {children}
                </button>
              ),
            }}
          />
        ) : (
          messages.plan_budgets_empty_body()
        )}
      </EmptyState>
    ) : (
      <EmptyState
        illustration="goal"
        title={messages.plan_goals_empty_title()}
        action={
          <button type="button" onClick={() => setGoalEditor({})} className="btn btn-secondary px-4 text-sm">
            <Icon name="plus" className="size-4" />
            {messages.plan_goal_new()}
          </button>
        }
      >
        {messages.plan_goals_empty_body()}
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
          asOf={dashboard.asOf}
          compact={compact}
          titleId="plan-detail-title"
          headingRef={headingRef}
          onEdit={() => setGoalEditor({ goal: shownGoal.goal })}
          onMove={() => moveGoal(shownGoal.goal)}
        />
      )
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col px-5 sm:px-7 lg:grid lg:max-h-[calc(48rem+1.5rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-10 lg:overflow-hidden lg:px-10 lg:pb-6 lg:short:pb-4 xl:gap-x-14">
        {phoneDetail ? (
          <section aria-labelledby="plan-detail-title" className="flex min-h-0 flex-1 flex-col">
            <Link
              to="/dashboard/budgets"
              search={(previous) => ({ ...previous, view, id: undefined })}
              replace
              onClick={(event) => {
                // Opened from the list just now: step back to it, so Back and this agree and its place is kept.
                if (openedFrom.current !== null && openedFrom.current === historyIndex() - 1) {
                  event.preventDefault()
                  router.history.back()
                }
              }}
              className="-ml-2 mb-3 inline-flex min-h-11 shrink-0 items-center gap-1 self-start rounded-control px-2 text-sm text-foreground-secondary hover:text-ink"
            >
              <Icon name="chevron-left" className="size-4" />
              {view === 'budgets' ? messages.plan_back_budgets() : messages.plan_back_goals()}
            </Link>
            {/* The way back stays put; the budget or goal scrolls under it. */}
            <div className="scroll-area min-h-0 flex-1 pb-6">{detail(true)}</div>
          </section>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex min-h-9 shrink-0 items-center justify-between gap-3">
              <TabList
                idPrefix="plan"
                panelId="plan-panel"
                label={messages.plan_tabs_label()}
                variant="segmented"
                className={wide ? 'w-56' : 'w-full'}
                value={view}
                onChange={showView}
                tabs={[
                  { id: 'budgets', label: messages.plan_tab_budgets() },
                  { id: 'goals', label: messages.plan_tab_goals() },
                ]}
              />
              {/* An empty list's own invitation is the one call to act. */}
              {wide && !empty && (
                <button type="button" onClick={newThing} className={`${QUIET_BUTTON} -mr-2`}>
                  <Icon name="plus" className="size-4" />
                  {view === 'budgets' ? messages.plan_budget_new() : messages.plan_goal_new()}
                </button>
              )}
            </div>

            {/* Phones: the tabs stay put and the panel scrolls; wider screens scroll the list inside it. */}
            <div
              id="plan-panel"
              role="tabpanel"
              aria-labelledby={`plan-tab-${view}`}
              className={`flex min-h-0 flex-1 flex-col ${wide ? '' : 'scroll-area pb-6'}`}
            >
              <Verdict sentence={view === 'budgets' ? planSentence(dashboard) : goalSentence(dashboard.goals, dashboard.asOf)} />

              {empty ? (
                !wide && <div className="mt-4">{emptyState}</div>
              ) : (
                <div className="mt-4 lg:relative lg:-mx-3 lg:overflow-y-auto lg:overscroll-contain lg:mt-6 lg:min-h-0 lg:flex-initial lg:px-3 lg:pb-4 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)] lg:short:mt-4">
                  <PlanList
                    view={view}
                    groups={view === 'budgets' ? budgets : goals}
                    selectedId={view === 'budgets' ? shownBudget?.id : shownGoal?.goal.id}
                    compact={!wide}
                    label={view === 'budgets' ? messages.plan_list_budgets_label() : messages.plan_list_goals_label()}
                    onOpen={() => {
                      if (!wide) openedFrom.current = historyIndex()
                    }}
                  />
                </div>
              )}

              {!empty && (
                <div className="mt-2 flex shrink-0 flex-wrap items-center gap-x-2">
                  {!wide && (
                    <button type="button" onClick={newThing} className={`${QUIET_BUTTON} -ml-2`}>
                      <Icon name="plus" className="size-4" />
                      {view === 'budgets' ? messages.plan_budget_new() : messages.plan_goal_new()}
                    </button>
                  )}
                  {view === 'budgets' && suggestions.length > 0 && (
                    <button type="button" onClick={() => setSuggesting(true)} className={`${QUIET_BUTTON} ${wide ? '-ml-2' : ''}`}>
                      <Icon name="sparkle" className="size-4" />
                      {messages.plan_budgets_suggest_more()}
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
            aria-label={empty ? (view === 'budgets' ? messages.plan_budgets_empty_title() : messages.plan_goals_empty_title()) : undefined}
            className="glass flex min-h-0 min-w-0 flex-col px-7 py-6 lg:short:px-6 lg:short:py-4"
          >
            {empty ? <div className="m-auto">{emptyState}</div> : detail(false)}
          </section>
        )}
      </div>

      <BudgetDialog
        open={budgetEditor !== null}
        initial={budgetEditor?.budget}
        dashboard={dashboard}
        onClose={() => setBudgetEditor(null)}
        onSave={saveBudget}
        onDelete={deleteBudget}
        onEditOther={(budget) => setBudgetEditor({ budget })}
      />
      <GoalDialog
        open={goalEditor !== null}
        initial={goalEditor?.goal}
        kind={goalEditor?.kind}
        dashboard={dashboard}
        onClose={() => setGoalEditor(null)}
        onSave={saveGoal}
        onDelete={deleteGoal}
      />
      <SuggestDialog open={suggesting} dashboard={dashboard} onClose={() => setSuggesting(false)} onAdd={addSuggested} />
    </div>
  )
}
