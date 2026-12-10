import { FieldError } from '~/components/ui/FieldError'
import { Icon } from '~/components/ui/Icon'
import { Segmented } from '~/components/ui/Segmented'
import { MANUAL_ACCOUNT_LABEL } from '~/lib/spending/accounts'
import * as messages from '~/paraglide/messages.js'
import { accountLabel } from './quick-add-flow'
import { STEP_LABEL } from './step-classes'
import type { StepProps } from './step-props'

/** Paid with / into: a pill for two accounts, a list for more, a quiet line when there's no choice. */
export function AccountField({
  draft,
  context,
  update,
  ids,
  error,
}: Pick<StepProps, 'draft' | 'context' | 'update' | 'ids'> & { error?: string }) {
  const into = draft.kind === 'received'
  const label = into ? messages.quick_add_account_label_into() : messages.quick_add_account_label_paid()
  if (context.payable.length <= 1) {
    const name = context.payable.length ? accountLabel(draft.accountId, context) : MANUAL_ACCOUNT_LABEL().toLowerCase()
    return (
      <p className="text-sm text-foreground-muted">
        {into ? messages.quick_add_account_only_into({ account: name }) : messages.quick_add_account_only_paid({ account: name })}
      </p>
    )
  }
  if (context.payable.length === 2) {
    return (
      <div data-focus-key="account">
        <Segmented
          label={label}
          value={draft.accountId}
          onChange={(accountId) => update({ accountId })}
          options={context.payable.map((account) => ({ value: account.id, label: account.name, detail: `·· ${account.mask}` }))}
        />
        <FieldError id={`${ids}-account-error`} message={error} />
      </div>
    )
  }
  return (
    <fieldset data-focus-key="account">
      <legend className={STEP_LABEL}>{label}</legend>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {context.payable.map((account) => (
          <label
            key={account.id}
            className="flex cursor-pointer items-center gap-3 rounded-control border border-border-light px-3.5 py-2 transition-colors hover:border-border-control has-[:checked]:border-accent has-[:checked]:bg-accent-bg has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus"
          >
            <input
              type="radio"
              name={`${ids}-account`}
              className="sr-only"
              checked={draft.accountId === account.id}
              onChange={() => update({ accountId: account.id })}
            />
            <Icon name={account.kind === 'credit' ? 'debt' : 'bank'} className="size-4 shrink-0 text-foreground-secondary" />
            <span className="min-w-0 flex-1 truncate text-md text-ink">{account.name}</span>
            <span className="num shrink-0 text-sm text-foreground-muted">·· {account.mask}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${ids}-account-error`} message={error} />
    </fieldset>
  )
}
