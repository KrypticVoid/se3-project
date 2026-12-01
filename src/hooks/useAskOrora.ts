import { useContext } from 'react'
import { AskOroraContext } from '~/components/ai/ask-context'

export function useAskOrora() {
  const context = useContext(AskOroraContext)
  if (!context) throw new Error('useAskOrora must be used inside <AskOroraProvider>')
  return context
}
