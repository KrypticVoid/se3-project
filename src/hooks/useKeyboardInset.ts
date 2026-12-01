import { useEffect, type RefObject } from 'react'

/**
 * Keeps a full-height phone sheet above the on-screen keyboard.
 *
 * iOS Safari doesn't shrink the layout (or `100dvh`) when the keyboard opens:
 * it overlays the page and may pan the visual viewport instead, so a sheet's
 * footer (Back / Next) ends up behind the keys, and the iOS decimal pad has no
 * return key to fall back on. This mirrors the visible area onto the element
 * as two CSS variables, updated as the keyboard comes and goes:
 *
 * - `--vvh`  the visible height, to size the sheet;
 * - `--kb`   how much of the layout viewport's bottom is hidden (keyboard plus
 *            any pan), to lift the sheet clear of it.
 *
 * Android Chrome resizes the page itself (the viewport meta asks for
 * `interactive-widget=resizes-content`), and there `--kb` stays 0.
 */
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
