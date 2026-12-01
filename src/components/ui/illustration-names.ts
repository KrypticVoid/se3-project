/**
 * The spot illustrations in public/illustrations, each a `<name>.svg` with a
 * generated `<name>.dark.svg` twin. Kept apart from Illustration.tsx so the
 * node tests (which can't load .tsx) can check every name has both files.
 *
 * - card       two bank cards (create an account)
 * - chart      a sketched bar chart (insights)
 * - compass    a compass and a wandering trail (not found)
 * - goal       a flag on a hill with a path up to it (goals)
 * - jar        a savings jar with coins (budgets)
 * - key        a key with a paper tag (sign in)
 * - magnifier  a magnifier over a street grid (search, no results)
 * - padlock    a padlock (encrypted on this device)
 * - receipt    a till receipt (transactions)
 */
export const ILLUSTRATIONS = ['card', 'chart', 'compass', 'goal', 'jar', 'key', 'magnifier', 'padlock', 'receipt'] as const

export type IllustrationName = (typeof ILLUSTRATIONS)[number]

/** Page-level decoration rather than a spot illustration: the landing's top-right corner. */
export const DECORATIONS = ['hero-corner'] as const

export type DecorationName = (typeof DECORATIONS)[number]
