import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'

export type PaneProps = { dashboard: Dashboard; period: Period | undefined; className?: string }
