/** Props for a tab's panel; `active: false` where the tabs aren't shown (wide screens show every panel). */
export function tabPanel(idPrefix: string, id: string, active = true) {
  return active ? { role: 'tabpanel' as const, id: `${idPrefix}-panel-${id}`, 'aria-labelledby': `${idPrefix}-tab-${id}` } : {}
}
