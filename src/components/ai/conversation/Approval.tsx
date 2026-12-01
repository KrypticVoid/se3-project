import { Icon } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { formatDayYear } from '~/lib/dates'
import { formatMoneyWhole, roundCents } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'

/** A change the model proposed, shown in full, waiting for a yes or a no. */
export function Approval({
  toolName,
  args,
  disabled,
  onAnswer,
}: {
  toolName: string
  args: unknown
  disabled: boolean
  onAnswer: (yes: boolean) => void
}) {
  const { dashboard } = useSpending()
  let title: string
  let detail: string
  let note: string | null = null
  let confirm: string
  if (toolName === 'create_budget') {
    const { category, monthlyLimit } = args as { category: keyof typeof CATEGORY_LABELS; monthlyLimit: number }
    const existing = dashboard?.budgets.rows.find((r) => r.category === category && r.budget.period.kind === 'monthly')
    title = existing ? 'Change this budget?' : 'Set this budget?'
    detail = `${CATEGORY_LABELS[category]} · ${formatMoneyWhole(roundCents(monthlyLimit * 100))} a month`
    if (existing) note = `Now ${formatMoneyWhole(existing.limit)} a month.`
    confirm = existing ? 'Change budget' : 'Set budget'
  } else {
    const { name, target, alreadySaved, dueDate } = args as { name: string; target: number; alreadySaved?: number; dueDate?: string }
    title = 'Start this savings goal?'
    detail = `${name} · ${formatMoneyWhole(roundCents(target * 100))}${dueDate ? ` by ${formatDayYear(dueDate)}` : ''}`
    if (alreadySaved) note = `${formatMoneyWhole(roundCents(alreadySaved * 100))} already saved.`
    confirm = 'Start goal'
  }
  return (
    <div className="glass animate-settle p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name="sparkle" className="size-4 text-accent-text" />
        {title}
      </p>
      <p className="mt-1.5 text-md text-ink">{detail}</p>
      {note && <p className="mt-0.5 text-sm text-foreground-secondary">{note}</p>}
      <p className="mt-1 text-xs text-foreground-muted">You can change or remove it any time in Budgets & goals.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={disabled} onClick={() => onAnswer(true)} className="btn btn-primary min-h-10 px-4 text-sm">
          {confirm}
        </button>
        <button type="button" disabled={disabled} onClick={() => onAnswer(false)} className="btn btn-ghost min-h-10 px-4 text-sm">
          Not now
        </button>
      </div>
    </div>
  )
}
