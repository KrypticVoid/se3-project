import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { z } from 'zod'
import { EmptyState } from '~/components/dashboard/parts'
import { BudgetDialog, BudgetItem, GoalDialog, GoalItem, suggestedBudgets } from '~/components/dashboard/Plan'
import { useQuickAdd } from '~/components/dashboard/QuickAdd'
import { Icon } from '~/components/ui/Icon'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { formatMonthLong } from '~/lib/dates'
import type { Budget, Goal } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/budgets')({
  head: () => ({ meta: [{ title: 'Budgets & goals · ORORA' }] }),
  // ?create=budget|save|debt opens the matching form (used by "Create a goal" in the add dialog).
  validateSearch: z.object({ create: z.enum(['budget', 'save', 'debt']).optional().catch(undefined) }),
  component: PlanPage,
})

type BudgetEditor = { budget?: Budget } | null
type GoalEditor = { goal?: Goal; kind?: 'save' | 'debt' } | null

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

  const accountLabel = (id?: string) => {
    const account = d.accounts.find((a) => a.id === id)
    return account ? `${account.name} ·· ${account.mask}` : undefined
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabList
        idPrefix="plan"
        label="Budgets or goals"
        className="mx-5 mb-3 shrink-0 sm:mx-7 lg:hidden"
        value={panel}
        onChange={setPanel}
        tabs={[
          { id: 'budgets', label: `Budgets (${d.budgets.rows.length})` },
          { id: 'goals', label: `Goals (${d.goals.length})` },
        ]}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 border-t border-border-light lg:grid-cols-2 lg:divide-x lg:divide-border-light">
        <section
          {...tabPanel('plan', 'budgets', !wide)}
          aria-labelledby="budgets-title"
          className={`min-h-0 flex-col ${panel === 'budgets' ? 'flex' : 'hidden lg:flex'}`}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-2 sm:px-7 lg:px-10 lg:pt-7">
            <div>
              <h2 id="budgets-title" className="font-display text-xl font-bold text-ink">
                Budgets
              </h2>
              <p className="text-sm text-foreground-secondary">
                {formatMonthLong(d.budgets.month)} · day {d.budgets.day} of {d.budgets.daysInMonth}
              </p>
            </div>
            <div className="flex gap-2">
              {suggestions.length > 0 && d.budgets.rows.length > 0 && (
                <button type="button" onClick={() => void addSuggested()} className="btn btn-ghost px-3 text-sm">
                  <Icon name="sparkle" className="size-4" />
                  Suggest more
                </button>
              )}
              <button type="button" onClick={() => setBudgetEditor({})} className="btn btn-primary px-3 text-sm">
                <Icon name="plus" className="size-4" />
                New budget
              </button>
            </div>
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
            {d.budgets.rows.length === 0 ? (
              <EmptyState
                illustration="jar"
                title="No budgets yet"
                action={
                  suggestions.length > 0 && (
                    <button type="button" onClick={() => void addSuggested()} className="btn btn-secondary px-4 text-sm">
                      <Icon name="sparkle" className="size-4" />
                      Create from my averages
                    </button>
                  )
                }
              >
                Set a monthly limit per category, or a budget for something specific, like a trip.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-border-light">
                {d.budgets.rows.map((row) => (
                  <BudgetItem
                    key={row.id}
                    row={row}
                    onEdit={() => setBudgetEditor({ budget: row.budget })}
                    onDelete={() => void safely(() => changeBudgets({ op: 'remove', ids: [row.id] }))}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>

        <section
          {...tabPanel('plan', 'goals', !wide)}
          aria-labelledby="goals-title"
          className={`min-h-0 flex-col ${panel === 'goals' ? 'flex' : 'hidden lg:flex'}`}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-2 sm:px-7 lg:px-10 lg:pt-7">
            <div>
              <h2 id="goals-title" className="font-display text-xl font-bold text-ink">
                Goals
              </h2>
              <p className="text-sm text-foreground-secondary">Savings to build and debt to pay down</p>
            </div>
            <button type="button" onClick={() => setGoalEditor({})} className="btn btn-primary px-3 text-sm">
              <Icon name="plus" className="size-4" />
              New goal
            </button>
          </header>
          <div className="scroll-area min-h-0 flex-1 px-5 pb-4 sm:px-7 lg:px-10">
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
              <ul className="divide-y divide-border-light">
                {d.goals.map((row) => (
                  <GoalItem
                    key={row.goal.id}
                    row={row}
                    accountLabel={accountLabel(row.goal.accountId)}
                    onMove={(direction) =>
                      openQuickAdd({ kind: row.goal.kind === 'save' ? 'saved' : 'debt', goalId: row.goal.id, direction })
                    }
                    onEdit={() => setGoalEditor({ goal: row.goal })}
                    onDelete={() => void safely(() => changeGoals({ op: 'remove', ids: [row.goal.id] }))}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <BudgetDialog
        open={budgetEditor !== null}
        initial={budgetEditor?.budget}
        dashboard={d}
        onClose={() => setBudgetEditor(null)}
        onSave={(budget) => changeBudgets({ op: 'upsert', items: [budget] })}
      />
      <GoalDialog
        open={goalEditor !== null}
        initial={goalEditor?.goal}
        kind={goalEditor?.kind}
        dashboard={d}
        onClose={() => setGoalEditor(null)}
        onSave={(goal) => changeGoals({ op: 'upsert', items: [goal] })}
      />
    </div>
  )
}
