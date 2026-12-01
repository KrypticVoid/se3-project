import { Icon, type IconName } from '~/components/ui/Icon'
import { TINT_BG } from '~/components/ui/tint-classes'
import type { CategoryTint } from '~/lib/spending/categories'

/** An icon on a soft pastel chip, like a category's. */
export function Chip({ icon, tint, className = 'size-10' }: { icon: IconName; tint: CategoryTint; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-control text-ink ${TINT_BG[tint]} ${className}`}>
      <Icon name={icon} className="size-[50%]" />
    </span>
  )
}
