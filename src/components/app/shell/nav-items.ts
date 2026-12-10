import type { IconName } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

export type NavItem = { to: string; label: () => string; short: () => string; icon: IconName; exact?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: messages.shell_nav_overview, short: messages.shell_nav_overview_short, icon: 'chart', exact: true },
  { to: '/dashboard/transactions', label: messages.shell_nav_transactions, short: messages.shell_nav_transactions_short, icon: 'table' },
  { to: '/dashboard/budgets', label: messages.shell_nav_plan, short: messages.shell_nav_plan_short, icon: 'wallet' },
  { to: '/dashboard/accounts', label: messages.shell_nav_accounts, short: messages.shell_nav_accounts_short, icon: 'bank' },
]
