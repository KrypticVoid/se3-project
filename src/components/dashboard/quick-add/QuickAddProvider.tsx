import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogLoading } from '~/components/ui/DialogLoading'
import { useSpending } from '~/hooks/useSpending'
import { usePreferences } from '~/hooks/usePreferences'
import * as messages from '~/paraglide/messages.js'
import { QuickAddContext, type OpenedPreset, type QuickAddPreset } from './quick-add-context'

// Downloaded when the dialog first opens, not with every dashboard.
const QuickAddFlow = lazy(() => import('./QuickAddFlow').then((module) => ({ default: module.QuickAddFlow })))

/** Owns the add dialog: open it with useQuickAdd(), or press N anywhere outside a text field. */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<OpenedPreset | null>(null)
  const [dirty, setDirty] = useState(false)
  // The answers so far, as the dialog's quiet context line ("Spent · R 250,00").
  const [context, setContext] = useState('')
  const { dashboard } = useSpending()
  const { shortcuts } = usePreferences()
  const ready = dashboard !== null

  const open = useCallback((next: QuickAddPreset, viaKey: boolean) => {
    setDirty(false)
    setContext('')
    setPreset({ ...next, nonce: Date.now(), viaKey })
  }, [])
  const openQuickAdd = useCallback((next: QuickAddPreset = {}) => open(next, false), [open])
  const close = useCallback(() => setPreset(null), [])

  // Single-key shortcut (WCAG 2.1.4): can be turned off in Profile; ignored while typing or loading.
  useEffect(() => {
    if (!shortcuts || !ready) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return
      // The target is normally an element, but a key event can come from the document or window itself.
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [role="combobox"], [contenteditable="true"], dialog')) return
      event.preventDefault()
      open({}, true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, shortcuts, ready])

  const value = useMemo(() => ({ openQuickAdd }), [openQuickAdd])

  return (
    <QuickAddContext.Provider value={value}>
      {children}
      {/* Phones: a sheet as tall as the question, its buttons resting on the keyboard. */}
      <Dialog
        open={preset !== null && ready}
        onClose={close}
        dirty={dirty}
        title={messages.quick_add_dialog_title()}
        size="md"
        quiet
        context={context || undefined}
      >
        {preset && dashboard && (
          <Suspense fallback={<DialogLoading />}>
            <QuickAddFlow key={preset.nonce} preset={preset} dashboard={dashboard} onDone={close} onDirty={setDirty} onContext={setContext} />
          </Suspense>
        )}
      </Dialog>
    </QuickAddContext.Provider>
  )
}
