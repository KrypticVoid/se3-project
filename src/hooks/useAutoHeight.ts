import { useLayoutEffect, useRef } from 'react'

/** Eases a box's height to its content's, measured outside React so it never re-renders the content. */
export function useAutoHeight(enabled: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const outer = box.current
    const inner = content.current
    if (!outer || !inner) return
    if (!enabled) {
      outer.style.height = ''
      return
    }
    let first = true
    const fit = () => {
      const height = `${inner.offsetHeight}px`
      if (outer.style.height === height) return
      if (first) {
        // The first size isn't a change: no easing as the dialog opens.
        outer.style.transition = 'none'
        outer.style.height = height
        void outer.offsetHeight
        outer.style.transition = ''
        first = false
      } else {
        outer.style.height = height
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(inner)
    return () => {
      observer.disconnect()
      outer.style.height = ''
    }
  }, [enabled])
  return { box, content }
}
