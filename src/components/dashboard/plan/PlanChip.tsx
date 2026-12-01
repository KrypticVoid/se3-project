import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { Icon, type IconName } from '~/components/ui/Icon'
import type { Category } from '~/lib/spending/categories'

/** A category's pastel chip, or a plain one with an icon for budgets without a category. */
export function PlanChip({ chip, className = 'size-8' }: { chip: Category | IconName; className?: string }) {
  if (chip === 'flag')
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-control bg-surface text-ink ${className}`}>
        <Icon name="flag" className="size-[55%]" />
      </span>
    )
  return <CategoryIcon category={chip as Category} className={className} />
}
