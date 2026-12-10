import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { TransactionsPage } from '~/components/transactions/TransactionsPage'
import { categorySchema } from '~/lib/spending/categories'
import { FLOWS, SORT_KEYS, SOURCES } from '~/lib/spending/transaction-filters'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/transactions')({
  head: () => ({ meta: [{ title: messages.shell_meta_transactions_title() }] }),
  // Every filter lives in the URL, so a filtered view can be bookmarked or shared.
  validateSearch: z.object({
    q: z.string().max(80).optional().catch(undefined),
    category: categorySchema.optional().catch(undefined),
    flow: z.enum(FLOWS).optional().catch(undefined),
    account: z.string().max(64).optional().catch(undefined),
    source: z.enum(SOURCES).optional().catch(undefined),
    sort: z.enum(SORT_KEYS).optional().catch(undefined),
    dir: z.enum(['asc', 'desc']).optional().catch(undefined),
    page: z.number().int().min(1).optional().catch(undefined),
  }),
  component: TransactionsPage,
})
