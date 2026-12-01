import { useId, useState, type FormEvent } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { MONEY_TYPING_NOTE } from '~/components/ui/money-typing-note'
import { MoneyInput } from '~/components/ui/MoneyInput'
import { errorText } from '~/lib/error-text'
import { CATEGORY_LABELS, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget } from '~/lib/spending/schema'
import { focusFirstInvalid } from './focus-first-invalid'
import { SAVE_FAILED, suggestedBudgets, suggestionProblem, toRands } from './plan-forms'

const PRE_TICKED = 4
const SHOWN_FIRST = 5

export type SuggestFormProps = { dashboard: Dashboard; onClose: () => void; onAdd: (budgets: Budget[]) => Promise<void> }

export function SuggestForm({ dashboard: d, onClose, onAdd }: SuggestFormProps) {
  const ids = useId()
  const [offers] = useState(() => suggestedBudgets(d).sort((a, b) => b.limit - a.limit))
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(offers.slice(0, PRE_TICKED).map((b) => b.id)))
  const [showAll, setShowAll] = useState(offers.length <= SHOWN_FIRST + 1)
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(offers.map((b) => [b.id, toRands(b.limit)])))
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
    const chosen = offers.flatMap((b) => {
      if (!picked.has(b.id)) return []
      const read = suggestionProblem(amounts[b.id] ?? '')
      if (read.error || !read.cents) {
        next[b.id] = read.error ?? 'Enter a limit, like 3 000.'
        return []
      }
      return [{ ...b, limit: read.cents }]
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
      setFormError(errorText(error, SAVE_FAILED))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={formError} />
        <ul className="-mx-2 flex flex-col">
          {(showAll ? offers : offers.slice(0, SHOWN_FIRST)).map((b) => {
            const category = b.category as SpendingCategory
            const checkId = `${ids}-${b.id}-pick`
            const error = errors[b.id]
            return (
              <li key={b.id} className="rounded-control px-2 py-1.5 hover:bg-surface">
                <div className="flex items-center gap-3">
                  <input
                    id={checkId}
                    type="checkbox"
                    checked={picked.has(b.id)}
                    onChange={(e) => toggle(b.id, e.target.checked)}
                    className="size-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  <label htmlFor={checkId} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <CategoryIcon category={category} className="size-8" />
                    <span className="min-w-0 truncate text-md text-foreground">{CATEGORY_LABELS[category]}</span>
                  </label>
                  <MoneyInput
                    className="w-36 shrink-0"
                    inputClassName="min-h-10 py-2"
                    aria-label={`${CATEGORY_LABELS[category]}, a month`}
                    value={amounts[b.id] ?? ''}
                    onValueChange={(text, _cents, how) => {
                      setAmounts((current) => ({ ...current, [b.id]: text }))
                      // Leaving the field only regroups it: the row's message and tick stay as they are.
                      if (how === 'tidied') return
                      setErrors((current) => (current[b.id] ? { ...current, [b.id]: '' } : current))
                      setNoted(null)
                      if (!picked.has(b.id)) toggle(b.id, true)
                    }}
                    onFiltered={() => setNoted(b.id)}
                    invalid={Boolean(error)}
                    describedBy={error ? `${checkId}-error` : noted === b.id ? `${checkId}-note` : undefined}
                  />
                </div>
                {error ? (
                  <p id={`${checkId}-error`} className="mt-1 text-right text-xs font-medium text-danger-text">
                    {error}
                  </p>
                ) : (
                  noted === b.id && (
                    <p id={`${checkId}-note`} aria-live="polite" className="mt-1 text-right text-xs text-foreground-secondary">
                      {MONEY_TYPING_NOTE}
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
            Show {offers.length - SHOWN_FIRST} more
          </button>
        )}
      </DialogBody>
      <DialogFooter>
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Cancel
        </button>
        <button type="submit" disabled={saving || picked.size === 0} className="btn btn-primary px-5">
          {saving ? 'Adding…' : picked.size === 0 ? 'Add budgets' : picked.size === 1 ? 'Add 1 budget' : `Add ${picked.size} budgets`}
        </button>
      </DialogFooter>
    </form>
  )
}
