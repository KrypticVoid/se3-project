import { useId, useState, type FormEvent } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { MoneyInput } from '~/components/ui/MoneyInput'
import { errorText } from '~/lib/error-text'
import { CATEGORY_LABELS, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { focusFirstInvalid } from './focus-first-invalid'
import { suggestedBudgets, suggestionProblem, toRands } from './plan-forms'

const PRE_TICKED = 4
const SHOWN_FIRST = 5

export type SuggestFormProps = { dashboard: Dashboard; onClose: () => void; onAdd: (budgets: Budget[]) => Promise<void> }

export function SuggestForm({ dashboard, onClose, onAdd }: SuggestFormProps) {
  const ids = useId()
  const [offers] = useState(() => suggestedBudgets(dashboard).sort((a, b) => b.limit - a.limit))
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(offers.slice(0, PRE_TICKED).map((budget) => budget.id)))
  const [showAll, setShowAll] = useState(offers.length <= SHOWN_FIRST + 1)
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(offers.map((budget) => [budget.id, toRands(budget.limit)])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // The row where a key was just left out, to say why there.
  const [noted, setNoted] = useState<string | null>(null)

  const toggle = (id: string, on: boolean) => {
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
    // An unticked row isn't added, so its amount no longer needs fixing.
    if (!on) setErrors((current) => (current[id] ? { ...current, [id]: '' } : current))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const next: Record<string, string> = {}
    const chosen = offers.flatMap((budget) => {
      if (!picked.has(budget.id)) return []
      const read = suggestionProblem(amounts[budget.id] ?? '')
      if (read.error || !read.cents) {
        next[budget.id] = read.error ?? messages.plan_budget_error_limit_required()
        return []
      }
      return [{ ...budget, limit: read.cents }]
    })
    setErrors(next)
    if (Object.keys(next).length) return focusFirstInvalid(form)
    if (!chosen.length) return
    setSaving(true)
    setFormError(null)
    try {
      await onAdd(chosen)
      onClose()
    } catch (error) {
      setFormError(errorText(error, messages.plan_form_save_failed()))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />
        <ul className="-mx-2 flex flex-col">
          {(showAll ? offers : offers.slice(0, SHOWN_FIRST)).map((budget) => {
            const category = budget.category as SpendingCategory
            const checkId = `${ids}-${budget.id}-pick`
            const error = errors[budget.id]
            return (
              <li key={budget.id} className="rounded-control px-2 py-1.5 hover:bg-surface">
                <div className="flex items-center gap-3">
                  <input
                    id={checkId}
                    type="checkbox"
                    checked={picked.has(budget.id)}
                    onChange={(event) => toggle(budget.id, event.target.checked)}
                    className="size-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  <label htmlFor={checkId} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <CategoryIcon category={category} className="size-8" />
                    <span className="min-w-0 truncate text-md text-foreground">{CATEGORY_LABELS[category]}</span>
                  </label>
                  <MoneyInput
                    className="w-36 shrink-0"
                    inputClassName="min-h-10 py-2"
                    aria-label={messages.plan_suggest_amount_label({ category: CATEGORY_LABELS[category] })}
                    value={amounts[budget.id] ?? ''}
                    onValueChange={(text, _cents, how) => {
                      setAmounts((current) => ({ ...current, [budget.id]: text }))
                      // Leaving the field only regroups it: the row's message and tick stay as they are.
                      if (how === 'tidied') return
                      setErrors((current) => (current[budget.id] ? { ...current, [budget.id]: '' } : current))
                      setNoted(null)
                      if (!picked.has(budget.id)) toggle(budget.id, true)
                    }}
                    onFiltered={() => setNoted(budget.id)}
                    invalid={Boolean(error)}
                    describedBy={error ? `${checkId}-error` : noted === budget.id ? `${checkId}-note` : undefined}
                  />
                </div>
                {error ? (
                  <p id={`${checkId}-error`} className="mt-1 text-right text-xs font-medium text-danger-text">
                    {error}
                  </p>
                ) : (
                  noted === budget.id && (
                    <p id={`${checkId}-note`} aria-live="polite" className="mt-1 text-right text-xs text-foreground-secondary">
                      {messages.ui_money_typing_note()}
                    </p>
                  )
                )}
              </li>
            )
          })}
        </ul>
        {!showAll && (
          <button
            type="button"
            onClick={() => {
              setShowAll(true)
              // The button goes away: keep keyboard focus on the first row it revealed.
              const revealed = offers[SHOWN_FIRST]
              if (revealed) requestAnimationFrame(() => document.getElementById(`${ids}-${revealed.id}-pick`)?.focus())
            }}
            className="btn btn-ghost mt-1 -ml-2 px-2 text-sm font-normal text-accent-text"
          >
            {messages.plan_suggest_show_more({ count: offers.length - SHOWN_FIRST })}
          </button>
        )}
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          {messages.common_cancel()}
        </button>
        <button type="submit" disabled={saving || picked.size === 0} className="btn btn-primary px-5">
          {saving ? messages.plan_suggest_adding() : picked.size === 0 ? messages.plan_suggest_submit_none() : messages.plan_suggest_submit({ count: picked.size })}
        </button>
      </DialogFooter>
    </form>
  )
}
