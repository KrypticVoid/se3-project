/**
 * Hand-drawn spot illustrations served from public/illustrations: ink linework
 * over grainy, slightly off-register copper / indigo / lime fills. Each has a
 * generated dark twin (`<name>.dark.svg`, chalk on navy; `pnpm illustrations:dark`).
 * Both images are lazy, so only the one for the current theme downloads.
 * They're decorative and carry empty alt text. Size the wrapper with a width class.
 *
 * - card       two bank cards (create an account)
 * - chart      a sketched bar chart (insights)
 * - compass    a compass and a wandering trail (not found)
 * - jar        a savings jar with coins (budgets)
 * - key        a key with a paper tag (sign in)
 * - magnifier  a magnifier over a street grid (search, no results)
 * - padlock    a padlock (encrypted on this device)
 * - receipt    a till receipt (transactions)
 */
export type IllustrationName = 'card' | 'chart' | 'compass' | 'jar' | 'key' | 'magnifier' | 'padlock' | 'receipt'

type IllustrationProps = {
  name: IllustrationName | 'hero-corner'
  className?: string
  width?: number
  height?: number
  /** `dark` always shows the chalk-on-navy twin, for art that sits on the ink band in either theme. */
  tone?: 'theme' | 'dark'
}

export default function Illustration({ name, className = '', width = 240, height = 240, tone = 'theme' }: IllustrationProps) {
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
      {tone === 'dark' ? (
        <img src={`/illustrations/${name}.dark.svg`} {...shared} className="block h-auto w-full" />
      ) : (
        <>
          <img src={`/illustrations/${name}.svg`} {...shared} className="block h-auto w-full dark:hidden" />
          <img src={`/illustrations/${name}.dark.svg`} {...shared} className="hidden h-auto w-full dark:block" />
        </>
      )}
    </span>
  )
}
