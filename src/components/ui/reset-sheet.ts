/** Clears what a drag left on a sheet, ready for the next time it opens. */
export function resetSheet(element: HTMLElement | null) {
  if (!element) return
  element.style.removeProperty('transform')
  element.style.removeProperty('transition')
  element.style.removeProperty('animation')
}
