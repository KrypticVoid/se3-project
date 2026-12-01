import { useEffect, useEffectEvent, type RefObject } from 'react'

export type DismissReason = 'pointer' | 'escape' | 'focus'

type DismissOptions = {
  /** Escape anywhere closes it too, for menus whose controls don't handle the key. */
  escape?: boolean
  /** Focus moving outside closes it too, so tabbing away doesn't leave it hanging open. */
  focus?: boolean
  /** Hears the press on its way down, before anything on the page can stop it. */
  capture?: boolean
}

/** While `open`, calls `onDismiss` on a press outside `inside` (and, if asked, on Escape or focus leaving). */
export function useDismiss(
  open: boolean,
  inside: readonly RefObject<HTMLElement | null>[],
  onDismiss: (reason: DismissReason) => void,
  { escape = false, focus = false, capture = false }: DismissOptions = {},
) {
  // Read at the moment of the event, so the listeners needn't be re-added when the caller's values change.
  const outside = useEffectEvent((target: EventTarget | null) => !inside.some((ref) => ref.current?.contains(target as Node)))
  const dismiss = useEffectEvent((reason: DismissReason) => onDismiss(reason))

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (outside(event.target)) dismiss('pointer')
    }
    const onFocus = (event: FocusEvent) => {
      if (outside(event.target)) dismiss('focus')
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss('escape')
    }
    document.addEventListener('pointerdown', onPointer, capture)
    if (escape) document.addEventListener('keydown', onKey)
    if (focus) document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('pointerdown', onPointer, capture)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  }, [open, escape, focus, capture])
}
