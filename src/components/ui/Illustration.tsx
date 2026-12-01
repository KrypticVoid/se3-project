import type { DecorationName, IllustrationName } from './illustration-names'

export type { IllustrationName } from './illustration-names'

/**
 * Hand-drawn spot illustrations served from public/illustrations: wobbly ink
 * linework over flat, solid pastel fills (peach, periwinkle, pistachio, powder,
 * cream) that sit inside the lines. Each has a generated dark twin
 * (`<name>.dark.svg`: chalk lines over dusky fills; `pnpm illustrations:dark`).
 * The names and what each shows live in ./illustration-names.ts.
 *
 * Both images are lazy, so only the one for the current theme downloads.
 * They're decorative and carry empty alt text. Size the wrapper with a width class.
 */

/**
 * Bumped whenever the artwork changes. The files keep their names and are
 * cached for a day (vite.config.ts), so without this returning visitors would
 * see the old art until the cache ran out.
 */
const ART_VERSION = 2

type IllustrationProps = {
  name: IllustrationName | DecorationName
  className?: string
  width?: number
  height?: number
}

export default function Illustration({ name, className = '', width = 240, height = 240 }: IllustrationProps) {
  const shared = {
    alt: '',
    width,
    height,
    loading: 'lazy',
    decoding: 'async',
    draggable: false,
  } as const
  // Default to block, unless the caller sets its own display (e.g. "hidden sm:block").
  const display = /(^|\s)(hidden|block|inline-block|flex|grid)(\s|$)/.test(className) ? '' : 'block'
  return (
    <span className={`pointer-events-none select-none ${display} ${className}`} aria-hidden="true">
      <img src={`/illustrations/${name}.svg?v=${ART_VERSION}`} {...shared} className="block h-auto w-full dark:hidden" />
      <img src={`/illustrations/${name}.dark.svg?v=${ART_VERSION}`} {...shared} className="hidden h-auto w-full dark:block" />
    </span>
  )
}
