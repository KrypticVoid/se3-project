import { useRef, type PointerEvent, type RefObject } from 'react'

// Dialog shows as a sheet below this width.
const PHONE = '(max-width: 639.98px)'
const SETTLE = 'transform 0.32s cubic-bezier(0.32, 0.72, 0, 1)'

/** Pointer handlers to drag a phone sheet down by its handle; `leave: false` settles it back to ask first. */
export function useSheetDrag(panel: RefObject<HTMLElement | null>, { enabled, leave, onDismiss }: { enabled: boolean; leave: boolean; onDismiss: () => void }) {
  const drag = useRef<{ id: number; startY: number; lastY: number; lastT: number; velocity: number } | null>(null)

  const move = (dy: number, settle: boolean) => {
    const el = panel.current
    if (!el) return
    el.style.transition = settle ? SETTLE : 'none'
    el.style.transform = dy === 0 ? '' : `translateY(${dy}px)`
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!enabled || event.button !== 0 || !window.matchMedia(PHONE).matches) return
    if ((event.target as Element).closest('button, a, input, select, textarea, [role="button"]')) return
    const el = panel.current
    if (!el) return
    // The opening slide fills forwards, which would hold the sheet in place against the finger.
    el.style.animation = 'none'
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, velocity: 0 }
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || event.pointerId !== d.id) return
    const elapsed = event.timeStamp - d.lastT
    if (elapsed > 0) d.velocity = (event.clientY - d.lastY) / elapsed
    d.lastY = event.clientY
    d.lastT = event.timeStamp
    const raw = event.clientY - d.startY
    // Upwards it only gives a little, and less the further it's pulled.
    move(raw >= 0 ? raw : -12 * Math.log1p(-raw / 12), false)
  }

  const end = (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = drag.current
    if (!d || event.pointerId !== d.id) return
    drag.current = null
    const el = panel.current
    const dy = event.clientY - d.startY
    const height = el?.offsetHeight ?? 600
    // A flick counts only if the finger was still moving when it let go.
    const flick = event.timeStamp - d.lastT < 80 && d.velocity > 0.5
    if (cancelled || !(dy > height / 3 || (dy > 24 && flick))) return move(0, true)
    if (!leave || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      move(0, !leave)
      return onDismiss()
    }
    el.style.transition = SETTLE.replace('0.32s', '0.2s')
    el.style.transform = 'translateY(100%)'
    window.setTimeout(onDismiss, 200)
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, false),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, true),
  }
}
