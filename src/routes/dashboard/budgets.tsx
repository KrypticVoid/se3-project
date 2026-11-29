import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { EmptyState } from '~/components/dashboard/parts'
import { BudgetDialog, BudgetItem, GoalDialog, GoalItem, PlanGlance, suggestedBudgets } from '~/components/dashboard/Plan'
import { useQuickAdd } from '~/components/dashboard/QuickAdd'
import { Icon } from '~/components/ui/Icon'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { budgetName, type BudgetRow } from '~/lib/spending/insights'
import type { Budget, Goal } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/budgets')({
  head: () => ({ meta: [{ title: 'Budgets & goals · ORORA' }] }),
  // ?create=budget|save|debt opens the matching form (used by "Create a goal" in the add dialog).
  validateSearch: z.object({ create: z.enum(['budget', 'save', 'debt']).optional().catch(undefined) }),
  component: PlanPage,
})

type BudgetEditor = { budget?: Budget } | null
type GoalEditor = { goal?: Goal; kind?: 'save' | 'debt' } | null

/** A quiet section label with its actions at the end of the line, as on the overview. */
function PaneHeading({ id, children, action }: { id: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="pane-title">
        {children}
      </h2>
      {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
    </div>
  )
}

const quietButton = 'btn btn-ghost min-h-8 px-2 text-sm whitespace-nowrap'

const ATTENTION: Record<BudgetRow['status'], number> = { over: 0, near: 1, ok: 2 }

/**
 * The budgets that need attention first, in the order the summary counts them:
 * over (most over first), then close to the limit, then the rest (fullest
 * first), with any not started yet at the end.
 */
function byAttention(a: BudgetRow, b: BudgetRow) {
  const rank = (r: BudgetRow) => (r.phase === 'upcoming' ? 3 : ATTENTION[r.status])
  return rank(a) - rank(b) || (a.status === 'over' ? b.spent - b.limit - (a.spent - a.limit) : b.ratio - a.ratio)
}

/** The budgets as a grid of rows: two columns when their space is wide enough. */
function BudgetGrid({ rows, onEdit }: { rows: BudgetRow[]; onEdit: (row: BudgetRow) => void }) {
  return (
    <ul className="grid gap-x-8 @min-[34rem]:grid-cols-2">
      {[...rows].sort(byAttention).map((row) => (
        <BudgetItem key={row.id} row={row} onEdit={() => onEdit(row)} />
      ))}
    </ul>
  )
}

/**
 * Budgets & goals, laid out like the overview:
 *   1. "This month": how the month's budgets are going, in one frosted card.
 *   2. The budgets on the page (no card), two columns of rows, with the goals
 *      beside them on a frosted panel, the way the overview's notes sit beside
 *      its chart.
 * Each list scrolls inside itself on large screens; phones stack the card and
 * one list at a time (tabs), all in one column that scrolls inside the page.
 */
function PlanPage() {
  const d = useDashboard()
  const { changeBudgets, changeGoals } = useSpending()
  const { openQuickAdd } = useQuickAdd()
  const { notify } = useToast()
  const safely = useSafeAction()
  const { create } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const wide = useMediaQuery('(min-width: 1024px)')

  const [panel, setPanel] = useState<'budgets' | 'goals'>('budgets')
  const [budgetEditor, setBudgetEditor] = useState<BudgetEditor>(null)
  const [goalEditor, setGoalEditor] = useState<GoalEditor>(null)

  // ?create=… opens a form, including when this page is already showing (e.g. from the add dialog).
  useEffect(() => {
    if (!create) return
    if (create === 'budget') {
      setPanel('budgets')
      setBudgetEditor({})
    } else {
      setPanel('goals')
      setGoalEditor({ kind: create })
    }
    void navigate({ search: (prev) => ({ ...prev, create: undefined }), replace: true })
  }, [create, navigate])

  const suggestions = suggestedBudgets(d)

  async function addSuggested() {
    const added = suggestions.map((b) => b.id)
    const ok = await safely(() => changeBudgets({ op: 'upsert', items: suggestions }))
    if (!ok) return
    notify({
      message: `Added ${added.length} budgets from your 3-month averages`,
      // Undo removes just these, keeping any other edits made meanwhile.
      action: { label: 'Undo', onClick: () => void safely(() => changeBudgets({ op: 'remove', ids: added })) },
    })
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

  const rows = d.budgets.rows
  const monthly = rows.filter((r) => r.budget.period.kind === 'monthly')
  const dated = rows.filter((r) => r.budget.period.kind === 'dates')
  const editBudget = (row: BudgetRow) => setBudgetEditor({ budget: row.budget })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-area flex min-h-0 flex-1 flex-col gap-6 px-5 pb-6 sm:px-7 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-10 lg:gap-y-[clamp(1.75rem,calc(6vh-1.25rem),4.5rem)] lg:overflow-hidden lg:px-10 lg:pb-6 lg:short:gap-y-5 lg:short:pb-4 xl:gap-x-12">
        <PlanGlance
          dashboard={d}
          onSuggest={suggestions.length > 0 ? () => void addSuggested() : undefined}
          className="shrink-0 lg:col-span-2"
        />

        <TabList
          idPrefix="plan"
          label="Budgets or goals"
          className="shrink-0 lg:hidden"
          value={panel}
          onChange={setPanel}
          tabs={[
            { id: 'budgets', label: `Budgets (${rows.length})` },
            { id: 'goals', label: `Goals (${d.goals.length})` },
          ]}
        />

        <section
          {...tabPanel('plan', 'budgets', !wide)}
          aria-labelledby="budgets-title"
          className={`min-w-0 flex-col lg:min-h-0 lg:pt-2.75 ${panel === 'budgets' ? 'flex' : 'hidden lg:flex'}`}
        >
          <PaneHeading
            id="budgets-title"
            action={
              <>
                {suggestions.length > 0 && rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void addSuggested()}
                    className={quietButton}
                    title={`Add budgets for ${suggestions.length} more ${suggestions.length === 1 ? 'category' : 'categories'} from your 3-month averages`}
                  >
                    <Icon name="sparkle" className="size-4" />
                    Suggest more
                  </button>
                )}
                <button type="button" onClick={() => setBudgetEditor({})} className={quietButton}>
                  <Icon name="plus" className="size-4" />
                  New budget
                </button>
              </>
            }
          >
            Budgets
          </PaneHeading>

          {rows.length === 0 ? (
            <EmptyState
              illustration="jar"
              title="No budgets yet"
              action={
                <button type="button" onClick={() => setBudgetEditor({})} className="btn btn-secondary px-4 text-sm">
                  <Icon name="plus" className="size-4" />
                  New budget
                </button>
              }
            >
              Set a monthly limit per category, or a budget for something specific, like a trip.
            </EmptyState>
          ) : (
            // Scrolls inside itself on large screens, fading out at the foot while there's more below.
            <div className="@container scroll-area -mx-2 mt-1 min-h-0 flex-1 px-2 lg:pb-5 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]">
              {dated.length > 0 && monthly.length > 0 && <h3 className="pt-1 text-xs text-foreground-muted">Every month</h3>}
              <BudgetGrid rows={monthly} onEdit={editBudget} />
              {dated.length > 0 && (
                <>
                  <h3 className={`pt-1 text-xs text-foreground-muted ${monthly.length > 0 ? 'mt-4' : ''}`}>Between dates</h3>
                  <BudgetGrid rows={dated} onEdit={editBudget} />
                </>
              )}
            </div>
          )}
        </section>

        <section
          {...tabPanel('plan', 'goals', !wide)}
          aria-labelledby="goals-title"
          className={`glass min-w-0 flex-col px-5 pt-2.5 pb-1 lg:max-h-full lg:min-h-0 lg:self-start ${panel === 'goals' ? 'flex' : 'hidden lg:flex'}`}
        >
          <PaneHeading
            id="goals-title"
            action={
              <button type="button" onClick={() => setGoalEditor({})} className={`${quietButton} -mr-2`}>
                <Icon name="plus" className="size-4" />
                New goal
              </button>
            }
          >
            Goals
          </PaneHeading>

          {d.goals.length === 0 ? (
            <EmptyState
              illustration="padlock"
              title="No goals yet"
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => setGoalEditor({ kind: 'save' })} className="btn btn-secondary px-4 text-sm">
                    <Icon name="savings" className="size-4" />
                    Save up
                  </button>
                  <button type="button" onClick={() => setGoalEditor({ kind: 'debt' })} className="btn btn-secondary px-4 text-sm">
                    <Icon name="debt" className="size-4" />
                    Pay off debt
                  </button>
                </div>
              }
            >
              Save for something, or track a debt as you pay it off.
            </EmptyState>
          ) : (
            <ul className="scroll-area -mr-3 mt-1 min-h-0 flex-1 pr-3 lg:pb-3 lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]">
              {d.goals.map((row) => (
                <GoalItem
                  key={row.goal.id}
                  row={row}
                  onMove={() => openQuickAdd({ kind: row.goal.kind === 'save' ? 'saved' : 'debt', goalId: row.goal.id, direction: 'toward' })}
                  onEdit={() => setGoalEditor({ goal: row.goal })}
                />
              ))}
            </ul>
          )}
        </section>
      </div>

      <BudgetDialog
        open={budgetEditor !== null}
        initial={budgetEditor?.budget}
        dashboard={d}
        onClose={() => setBudgetEditor(null)}
        onSave={(budget) => changeBudgets({ op: 'upsert', items: [budget] })}
        onDelete={deleteBudget}
      />
      <GoalDialog
        open={goalEditor !== null}
        initial={goalEditor?.goal}
        kind={goalEditor?.kind}
        dashboard={d}
        onClose={() => setGoalEditor(null)}
        onSave={(goal) => changeGoals({ op: 'upsert', items: [goal] })}
        onDelete={deleteGoal}
      />
    </div>
  )
}
