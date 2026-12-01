export type PageMeta = {
  title: string
  /** A shorter title for phones, where the long one would be cut off. */
  short?: string
  period?: boolean
  needsData: boolean
  /** The page places the period picker itself, not the title row. */
  ownPeriod?: boolean
  /** Phones: the page scrolls inside its own list, not as one column. */
  fixedOnPhone?: boolean
  /**
   * Phones: the title and the page's tabs stay put while only the content under them scrolls. On a phone
   * held sideways there isn't the height for that, and the page scrolls as one column again.
   */
  headerStaysOnPhone?: boolean
}

function greeting(name: string) {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return `${part}, ${name.split(' ')[0]}`
}

export function pageFor(pathname: string, name: string): PageMeta {
  if (pathname.startsWith('/dashboard/transactions')) return { title: 'Transactions', period: true, needsData: true, fixedOnPhone: true }
  if (pathname.startsWith('/dashboard/budgets')) return { title: 'Budgets & goals', needsData: true, headerStaysOnPhone: true }
  if (pathname.startsWith('/dashboard/accounts')) {
    return { title: 'Accounts & statements', short: 'Accounts', needsData: true, headerStaysOnPhone: true }
  }
  if (pathname.startsWith('/dashboard/profile')) return { title: 'Profile', needsData: false }
  if (pathname.startsWith('/dashboard/ask')) return { title: 'Ask ORORA', needsData: true, fixedOnPhone: true }
  return { title: greeting(name), period: true, needsData: true, ownPeriod: true, headerStaysOnPhone: true }
}
