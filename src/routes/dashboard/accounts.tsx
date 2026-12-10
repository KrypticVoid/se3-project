import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AccountsPage } from '~/components/banking/AccountsPage'
import * as messages from '~/paraglide/messages.js'

export const Route = createFileRoute('/dashboard/accounts')({
  head: () => ({ meta: [{ title: messages.shell_meta_accounts_title() }] }),
  validateSearch: z.object({
    // From a transaction's details: opens that account's bank to choose accounts, this one unticked.
    account: z.string().max(64).optional().catch(undefined),
    // Opens Connect a bank straight away.
    connect: z.literal(1).optional().catch(undefined),
    // Opens Upload a statement straight away.
    upload: z.literal(1).optional().catch(undefined),
  }),
  component: AccountsPage,
})
