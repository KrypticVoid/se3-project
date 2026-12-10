import { z } from 'zod'
import { CATEGORY_LABELS, categorySchema } from '~/lib/spending/categories'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { periodSchema, type Period } from '~/lib/spending/schema'

const PAGES = ['overview', 'transactions', 'budgets', 'accounts', 'profile'] as const

/** The page the small Ask panel is open over, sent with each question so "this" has a meaning. */
export const screenSchema = z
  .object({
    page: z.enum(PAGES),
    period: periodSchema,
    search: z.string().max(80).optional(),
    category: categorySchema.optional(),
    view: z.enum(['budgets', 'goals']).optional(),
    id: z
      .string()
      .regex(/^[\w-]{1,48}$/)
      .optional(),
  })
  .strict()

export type Screen = z.infer<typeof screenSchema>

const PAGE_PATHS: Record<string, Screen['page']> = {
  '/dashboard': 'overview',
  '/dashboard/transactions': 'transactions',
  '/dashboard/budgets': 'budgets',
  '/dashboard/accounts': 'accounts',
  '/dashboard/profile': 'profile',
}

/** Null on pages without one: the Ask page itself and the welcome. */
export function screenFrom(pathname: string, search: Record<string, unknown>, period: Period): Screen | null {
  const page = PAGE_PATHS[pathname.replace(/\/+$/, '') || '/']
  if (!page) return null
  const parsed = screenSchema.safeParse({
    page,
    period,
    ...(page === 'transactions' && { search: search.q, category: search.category }),
    ...(page === 'budgets' && { view: search.view, id: search.id }),
  })
  return parsed.success ? parsed.data : { page, period }
}

const PAGE_TEXT: Record<Screen['page'], string> = {
  overview: 'the overview, with the period’s spending, ORORA’s read and its notes',
  transactions: 'the transactions list',
  budgets: 'the budgets and goals page',
  accounts: 'the bank accounts page',
  profile: 'their profile and settings',
}

/** For the system prompt; the search text is quoted as data, since the person typed it. */
export function screenNote(screen: Screen) {
  const period = PERIOD_OPTIONS.find((option) => option.id === screen.period)?.label.toLowerCase() ?? screen.period
  const details = [
    screen.page === 'budgets' && screen.view ? `showing ${screen.view}` : null,
    screen.id ? `with the ${screen.view === 'goals' ? 'goal' : 'budget'} whose id is ${screen.id} open` : null,
    screen.search ? `searched for ${JSON.stringify(screen.search)}` : null,
    screen.category ? `filtered to ${CATEGORY_LABELS[screen.category]}` : null,
  ].filter(Boolean)
  return [
    `They're asking from a small panel over ${PAGE_TEXT[screen.page]}${details.length ? `, ${details.join(', ')}` : ''}, for ${period}.`,
    'When they say "this", "here" or "these", they mean what that page shows. Keep answers short: the panel is narrow.',
  ].join(' ')
}
