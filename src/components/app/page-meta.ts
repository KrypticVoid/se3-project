import * as messages from '~/paraglide/messages.js'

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
  /** Phones: the title and tabs stay put and only the content scrolls, except held sideways. */
  headerStaysOnPhone?: boolean
}

function greeting(name: string) {
  const hour = new Date().getHours()
  const first = name.split(' ')[0] ?? name
  const message = hour < 12 ? messages.shell_greeting_morning : hour < 18 ? messages.shell_greeting_afternoon : messages.shell_greeting_evening
  return message({ name: first })
}

export function pageFor(pathname: string, name: string): PageMeta {
  if (pathname.startsWith('/dashboard/transactions')) {
    return { title: messages.shell_page_transactions_title(), period: true, needsData: true, fixedOnPhone: true }
  }
  if (pathname.startsWith('/dashboard/budgets')) return { title: messages.shell_page_plan_title(), needsData: true, headerStaysOnPhone: true }
  if (pathname.startsWith('/dashboard/accounts')) {
    return { title: messages.shell_page_accounts_title(), short: messages.shell_page_accounts_short_title(), needsData: true, headerStaysOnPhone: true }
  }
  if (pathname.startsWith('/dashboard/profile')) return { title: messages.shell_page_profile_title(), needsData: false }
  if (pathname.startsWith('/dashboard/ask')) return { title: messages.shell_page_ask_title(), needsData: true, fixedOnPhone: true }
  return { title: greeting(name), period: true, needsData: true, ownPeriod: true, headerStaysOnPhone: true }
}
