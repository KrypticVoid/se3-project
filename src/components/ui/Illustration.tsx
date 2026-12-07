import type { DecorationName, IllustrationName } from './illustration-names'

export type { IllustrationName } from './illustration-names'

// Bump when the artwork changes: the files keep their names and are cached for a day (vite.config.ts).
const ART_VERSION = 2

type IllustrationProps = {
  name: IllustrationName | DecorationName
  className?: string
  width?: number
  height?: number
}

/** A decorative spot illustration with its dark twin; both are lazy, so only the shown one downloads. */
export function Illustration({ name, className = '', width = 240, height = 240 }: IllustrationProps) {
  const shared = {
    width,
    height,
    loading: 'lazy',
    decoding: 'async',
    draggable: false,
  } as const
  // Block, unless the caller sets its own display ("hidden sm:block").
  const display = /(^|\s)(hidden|block|inline-block|flex|grid)(\s|$)/.test(className) ? '' : 'block'
  return (
    <span className={`pointer-events-none select-none ${display} ${className}`} aria-hidden="true">
      <img src={`/illustrations/${name}.svg?v=${ART_VERSION}`} alt="" {...shared} className="block h-auto w-full dark:hidden" />
      <img src={`/illustrations/${name}.dark.svg?v=${ART_VERSION}`} alt="" {...shared} className="hidden h-auto w-full dark:block" />
    </span>
  )
}
