// Apart from Illustration.tsx, so the node tests (which can't load .tsx) can check every file exists.
export const ILLUSTRATIONS = ['card', 'chart', 'compass', 'goal', 'jar', 'key', 'magnifier', 'padlock', 'receipt'] as const

export type IllustrationName = (typeof ILLUSTRATIONS)[number]

/** Page decoration rather than spot art: the landing's top-right corner. */
export const DECORATIONS = ['hero-corner'] as const

export type DecorationName = (typeof DECORATIONS)[number]
