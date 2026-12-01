import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { EmptyState } from '~/components/ui/EmptyState'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import { useDashboard } from '~/hooks/useDashboard'

export function NoTransactionsYet() {
  const d = useDashboard()
  const { openQuickAdd } = useQuickAdd()
  const [uploading, setUploading] = useState(false)
  return (
    <section aria-labelledby="transactions-title" className="flex min-h-0 flex-1 flex-col items-center justify-center border-t border-border-light py-8">
      <h2 id="transactions-title" className="sr-only">
        Transactions
      </h2>
      <EmptyState
        illustration="receipt"
        title="No transactions yet"
        action={
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => openQuickAdd()} className="btn btn-primary px-4 text-sm">
                Add a transaction
              </button>
              <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-4 text-sm">
                Upload a statement
              </button>
            </div>
            <Link to="/dashboard/accounts" search={{ connect: 1 }} className="text-sm text-accent-text underline-offset-2 hover:underline">
              Connect a bank
            </Link>
          </div>
        }
      >
        Add what you spend yourself, or bring in a statement or a bank.
      </EmptyState>
      <StatementDialog open={uploading} dashboard={d} onClose={() => setUploading(false)} />
    </section>
  )
}
