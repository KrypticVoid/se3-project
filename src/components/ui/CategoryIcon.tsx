import { CATEGORY_TINTS, type Category } from '~/lib/spending/categories'
import { Icon } from './Icon'
import { TINT_BG } from './tint-classes'

/** A category's icon on its pastel chip; the tint only groups, as a label always names the category. */
export function CategoryIcon({ category, className = 'size-9' }: { category: Category; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-control text-ink ${TINT_BG[CATEGORY_TINTS[category]]} ${className}`}
    >
      <Icon name={category} className="size-[55%]" />
    </span>
  )
}
