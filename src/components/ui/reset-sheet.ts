/** Clears what a drag left on a sheet, ready for the next time it opens. */
export function resetSheet(el: HTMLElement | null) {
  if (!el) return
  el.style.removeProperty('transform')
  el.style.removeProperty('transition')
  el.style.removeProperty('animation')
}
