import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { EmptyState } from '~/components/ui/EmptyState'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import { useDashboard } from '~/hooks/useDashboard'
import * as messages from '~/paraglide/messages.js'

export function NoTransactionsYet() {
  const dashboard = useDashboard()
  const { openQuickAdd } = useQuickAdd()
  const [uploading, setUploading] = useState(false)
  return (
    <section aria-labelledby="transactions-title" className="flex min-h-0 flex-1 flex-col items-center justify-center border-t border-border-light py-8">
      <h2 id="transactions-title" className="sr-only">
        {messages.transactions_title()}
      </h2>
      <EmptyState
        illustration="receipt"
        title={messages.transactions_empty_title()}
        action={
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => openQuickAdd()} className="btn btn-primary px-4 text-sm">
                {messages.transactions_empty_add_button()}
              </button>
              <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-4 text-sm">
                {messages.transactions_empty_upload_button()}
              </button>
            </div>
            <Link to="/dashboard/accounts" search={{ connect: 1 }} className="text-sm text-accent-text underline-offset-2 hover:underline">
              {messages.transactions_empty_connect_link()}
            </Link>
          </div>
        }
      >
        {messages.transactions_empty_body()}
      </EmptyState>
      <StatementDialog open={uploading} dashboard={dashboard} onClose={() => setUploading(false)} />
    </section>
  )
}
