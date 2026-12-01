import { useContext } from 'react'
import { QuickAddContext } from '~/components/dashboard/quick-add/quick-add-context'

export function useQuickAdd() {
  const context = useContext(QuickAddContext)
  if (!context) throw new Error('useQuickAdd must be used inside <QuickAddProvider>')
  return context
}
