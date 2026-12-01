export function visibleNotes<T>(notes: T[], limit: number | undefined, expanded: boolean): T[] {
  return limit === undefined || expanded ? notes : notes.slice(0, Math.max(0, limit))
}
