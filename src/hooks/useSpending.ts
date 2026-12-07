import { useContext } from 'react'
import { SpendingContext } from '~/components/app/spending-context'

export function useSpending() {
  const context = useContext(SpendingContext)
  if (!context) throw new Error('useSpending must be used inside <SpendingProvider>')
  return context
}
