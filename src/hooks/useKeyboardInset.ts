import { useEffect, type RefObject } from 'react'

/** Sets --vvh (the visible height) and --kb (what the keyboard covers) on a sheet, as iOS overlays the keyboard without shrinking 100dvh. */
export function useKeyboardInset(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const element = ref.current
    const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
    if (!enabled || !element || !viewport) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const hidden = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        element.style.setProperty('--kb', `${Math.round(hidden)}px`)
        element.style.setProperty('--vvh', `${Math.round(viewport.height)}px`)
      })
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      element.style.removeProperty('--kb')
      element.style.removeProperty('--vvh')
    }
  }, [ref, enabled])
}
