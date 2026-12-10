import { useRef, type PointerEvent, type RefObject } from 'react'

// Dialog shows as a sheet below this width.
const PHONE = '(max-width: 639.98px)'
const SETTLE = 'transform 0.32s cubic-bezier(0.32, 0.72, 0, 1)'

/** Pointer handlers to drag a phone sheet down by its handle; `leave: false` settles it back to ask first. */
export function useSheetDrag(panel: RefObject<HTMLElement | null>, { enabled, leave, onDismiss }: { enabled: boolean; leave: boolean; onDismiss: () => void }) {
  const drag = useRef<{ id: number; startY: number; lastY: number; lastT: number; velocity: number } | null>(null)

  const move = (offset: number, settle: boolean) => {
    const element = panel.current
    if (!element) return
    element.style.transition = settle ? SETTLE : 'none'
    element.style.transform = offset === 0 ? '' : `translateY(${offset}px)`
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!enabled || event.button !== 0 || !window.matchMedia(PHONE).matches) return
    if ((event.target as Element).closest('button, a, input, select, textarea, [role="button"]')) return
    const element = panel.current
    if (!element) return
    // The opening slide fills forwards, which would hold the sheet in place against the finger.
    element.style.animation = 'none'
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, velocity: 0 }
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const gesture = drag.current
    if (!gesture || event.pointerId !== gesture.id) return
    const elapsed = event.timeStamp - gesture.lastT
    if (elapsed > 0) gesture.velocity = (event.clientY - gesture.lastY) / elapsed
    gesture.lastY = event.clientY
    gesture.lastT = event.timeStamp
    const raw = event.clientY - gesture.startY
    // Upwards it only gives a little, and less the further it's pulled.
    move(raw >= 0 ? raw : -12 * Math.log1p(-raw / 12), false)
  }

  const end = (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const gesture = drag.current
    if (!gesture || event.pointerId !== gesture.id) return
    drag.current = null
    const element = panel.current
    const offset = event.clientY - gesture.startY
    const height = element?.offsetHeight ?? 600
    // A flick counts only if the finger was still moving when it let go.
    const flick = event.timeStamp - gesture.lastT < 80 && gesture.velocity > 0.5
    if (cancelled || !(offset > height / 3 || (offset > 24 && flick))) return move(0, true)
    if (!leave || !element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      move(0, !leave)
      return onDismiss()
    }
    element.style.transition = SETTLE.replace('0.32s', '0.2s')
    element.style.transform = 'translateY(100%)'
    window.setTimeout(onDismiss, 200)
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, false),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, true),
  }
}
