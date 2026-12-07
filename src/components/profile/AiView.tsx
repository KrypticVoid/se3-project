import { useAiMode } from '~/hooks/useAiMode'
import { AiSection } from './AiSection'

/** The AI section, or a plain word if this account doesn't have ORORA's AI (an old link). */
export function AiView() {
  const { ready, available } = useAiMode()
  if (ready && !available) {
    return <p className="px-5 pt-4 text-md text-foreground-secondary sm:px-7">ORORA’s AI isn’t on for your account.</p>
  }
  return <AiSection className="pt-2" />
}
