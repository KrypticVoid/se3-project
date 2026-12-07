import type { IconName } from '~/components/ui/Icon'

export type NavItem = { to: string; label: string; short: string; icon: IconName; exact?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Overview', short: 'Home', icon: 'chart', exact: true },
  { to: '/dashboard/transactions', label: 'Transactions', short: 'Activity', icon: 'table' },
  { to: '/dashboard/budgets', label: 'Budgets & goals', short: 'Plan', icon: 'wallet' },
  { to: '/dashboard/accounts', label: 'Accounts', short: 'Accounts', icon: 'bank' },
]
