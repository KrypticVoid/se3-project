import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { StatementDialog } from '~/components/banking/StatementDialog'
import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { useQuickAdd } from '~/hooks/useQuickAdd'
import type { Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

/** The overview before there's anything in it: one calm story instead of a page of zeros. */
export function StartHere({ dashboard }: { dashboard: Dashboard }) {
  const { openQuickAdd } = useQuickAdd()
  const [uploading, setUploading] = useState(false)
  return (
    <section aria-labelledby="start-here-title" className="mx-auto my-auto flex w-full max-w-lg flex-col items-center px-5 py-6 text-center phone-short:py-2">
      <Illustration name="receipt" className="w-28 phone-short:w-20 lg:w-32" />
      <h2 id="start-here-title" className="mt-3 font-display text-[1.75rem] leading-tight font-normal text-ink">
        {messages.overview_start_title()}
      </h2>
      <p className="mt-2 text-md leading-relaxed text-foreground-secondary">
        {messages.overview_start_body()}
      </p>
      <div className="mt-6 flex w-full flex-col gap-2 phone-short:mt-5 sm:w-auto sm:flex-row">
        <button type="button" onClick={() => openQuickAdd()} className="btn btn-primary px-5 py-3 whitespace-nowrap">
          <Icon name="plus" className="size-4" />
          {messages.overview_start_add()}
        </button>
        <button type="button" onClick={() => setUploading(true)} className="btn btn-secondary px-5 py-3 whitespace-nowrap">
          <Icon name="upload" className="size-4" />
          {messages.overview_start_upload()}
        </button>
      </div>
      {/* ?connect=1 opens the Connect a bank dialog on Accounts. */}
      <Link
        to="/dashboard/accounts"
        search={{ connect: 1 }}
        className="mt-4 inline-flex min-h-11 items-center text-sm text-accent-text hover:underline phone-short:mt-2"
      >
        {messages.overview_start_connect()}
      </Link>
      <StatementDialog open={uploading} dashboard={dashboard} onClose={() => setUploading(false)} />
    </section>
  )
}
