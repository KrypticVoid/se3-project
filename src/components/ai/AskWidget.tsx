import { useAskOrora } from '~/hooks/useAskOrora'
import { AskLauncher } from './AskLauncher'
import { AskPanel } from './AskPanel'

/** Ask ORORA over any page but its own, without leaving the page. */
export function AskWidget() {
  const { enabled, panelOpen, onAskPage } = useAskOrora()
  if (!enabled || onAskPage) return null
  return panelOpen ? <AskPanel /> : <AskLauncher />
}
