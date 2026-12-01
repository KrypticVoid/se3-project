// Types for illustration-palette.mjs, so the strict TypeScript guard test can import it.

export type IllustrationRole =
  | 'ink'
  | 'paper'
  | 'cream'
  | 'peach'
  | 'periwinkle'
  | 'pistachio'
  | 'powder'
  | 'mist'
  | 'lavender'
  | 'glint'

export declare const LIGHT: Readonly<Record<IllustrationRole, string>>
export declare const BRAND_COPPER: string
export declare const DARK: Readonly<Record<string, string>>
export declare const OVERRIDES: Readonly<Record<string, Readonly<Record<string, string>>>>
export declare function toDark(name: string, svg: string): string
