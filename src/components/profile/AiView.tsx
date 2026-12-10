import { useAiMode } from '~/hooks/useAiMode'
import * as messages from '~/paraglide/messages.js'
import { AiSection } from './AiSection'

/** The AI section, or a plain word if this account doesn't have ORORA's AI (an old link). */
export function AiView() {
  const { ready, available } = useAiMode()
  if (ready && !available) {
    return <p className="px-5 pt-4 text-md text-foreground-secondary sm:px-7">{messages.profile_ai_unavailable()}</p>
  }
  return <AiSection className="pt-2" />
}
