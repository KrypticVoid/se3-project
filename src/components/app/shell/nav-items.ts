import type { IconName } from '~/components/ui/Icon'
import { m } from '~/paraglide/messages.js'

export type NavItem = { to: string; label: () => string; short: () => string; icon: IconName; exact?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: m.shell_nav_overview, short: m.shell_nav_overview_short, icon: 'chart', exact: true },
  { to: '/dashboard/transactions', label: m.shell_nav_transactions, short: m.shell_nav_transactions_short, icon: 'table' },
  { to: '/dashboard/budgets', label: m.shell_nav_plan, short: m.shell_nav_plan_short, icon: 'wallet' },
  { to: '/dashboard/accounts', label: m.shell_nav_accounts, short: m.shell_nav_accounts_short, icon: 'bank' },
]
