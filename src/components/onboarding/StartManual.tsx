import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'
import { StartChoice } from './StartChoice'
import { StepHeading } from './StepHeading'

const CAN = [messages.welcome_manual_can_add, messages.welcome_manual_can_upload]

/** Starting without a bank: what still works, what waits for one, and the two ways in. */
export function StartManual({
  line,
  busy,
  statementReady,
  onUpload,
  onClean,
  onConnect,
}: {
  line: string | null
  busy: boolean
  /** The statement reader waits for the first load, to check rows against what's here. */
  statementReady: boolean
  onUpload: () => void
  onClean: () => void
  onConnect: () => void
}) {
  return (
    <div>
      <StepHeading line={line} title={messages.welcome_manual_title()}>
        {messages.welcome_manual_body()}
      </StepHeading>

      <ul className="mt-4 flex flex-col gap-1.5 text-sm">
        {CAN.map((can) => (
          <li key={can()} className="flex gap-2 text-ink">
            <Icon name="check" className="mt-0.5 size-4 shrink-0 text-success-text" />
            {can()}
          </li>
        ))}
        <li className="flex gap-2 text-foreground-secondary">
          <Icon name="close" className="mt-0.5 size-4 shrink-0 text-foreground-muted" />
          {messages.welcome_manual_cannot_sync()}
        </li>
      </ul>

      <ul className="mt-6 flex flex-col gap-2.5">
        <li>
          <StartChoice
            illustration="receipt"
            title={messages.welcome_start_statement_title()}
            line={statementReady ? messages.welcome_start_statement_line() : messages.welcome_start_statement_loading()}
            onClick={onUpload}
            disabled={busy || !statementReady}
          />
        </li>
        <li>
          <StartChoice illustration="goal" title={messages.welcome_manual_clean_title()} line={messages.welcome_manual_clean_line()} onClick={onClean} disabled={busy} quiet />
        </li>
      </ul>

      <p className="mt-4 text-center text-sm text-foreground-secondary">
        <button type="button" onClick={onConnect} disabled={busy} className="inline-action font-medium text-ink underline underline-offset-2">
          {messages.welcome_manual_connect_instead()}
        </button>
      </p>
    </div>
  )
}
