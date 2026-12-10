import { IdentityCheck } from '~/components/identity/IdentityCheck'
import * as messages from '~/paraglide/messages.js'
import { StepHeading } from './StepHeading'

/** Before a first bank link: the bank's identity check, in the welcome's own column. */
export function StartVerify({ fullName, onBack, onVerified }: { fullName: string; onBack: () => void; onVerified: () => void }) {
  return (
    <div>
      {/* No "Step 2 of 2" here: the check's own three steps are the progress that matters. */}
      <StepHeading line={null} title={messages.welcome_verify_title()}>
        {messages.identity_intro()}
      </StepHeading>
      {/* Frosted from tablets up; on phones the form takes the full width. */}
      <div className="mt-7 sm:mt-6 sm:rounded-card sm:border sm:border-glass-line sm:bg-glass sm:p-6 sm:backdrop-blur-md">
        <IdentityCheck fullName={fullName} intro={false} onCancel={onBack} continueLabel={messages.banking_connect_identity_continue()} onVerified={onVerified} />
      </div>
    </div>
  )
}
