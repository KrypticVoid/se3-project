import { CATEGORY_TINT, type Category, type CategoryTint } from '~/lib/spending/categories'

// One stroke icon set on a 24px grid, drawn for this app. Icons inherit
// currentColor, so they follow text tokens in both themes.

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

const PATHS = {
  sun: `${circle(12, 12, 4)}M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4`,
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  refresh: 'M20 11a8 8 0 0 0-14.6-4.5M4 3.5v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20.5v-4h-4',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V8a4 4 0 0 1 8 0v3M12 15v2',
  shield: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3zM9 12l2 2 4-4',
  search: `${circle(11, 11, 6.5)}M20 20l-4.2-4.2`,
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-left': 'M15 6l-6 6 6 6',
  'chevron-right': 'M9 6l6 6-6 6',
  'arrow-right': 'M5 12h14M13 6l6 6-6 6',
  'trend-up': 'M4 17l6-6 4 4 6-7M14 8h6v6',
  'trend-down': 'M4 7l6 6 4-4 6 7M14 16h6v-6',
  check: 'M5 12.5l4.5 4.5L19 7',
  alert: 'M12 4L2.8 19.5h18.4L12 4zM12 10v4M12 16.8v.1',
  info: `${circle(12, 12, 9)}M12 11v5M12 7.9v.1`,
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7L19 16z',
  close: 'M6 6l12 12M18 6L6 18',
  user: `${circle(12, 8, 4)}M4.5 20.5a7.5 7.5 0 0 1 15 0`,
  logout: 'M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 16l4-4-4-4M19 12H9',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  chart: 'M4 20V11M10 20V5M16 20v-6M3 20h18',
  device: 'M4 5h16v11H4zM2 19.5h20',
  repeat: 'M17 3l3 3-3 3M4 12v-2a4 4 0 0 1 4-4h12M7 21l-3-3 3-3M20 12v2a4 4 0 0 1-4 4H4',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  wallet: 'M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7zM4 7l12-3v3M16 13.5h1',
  // Categories
  groceries: 'M3 10h18l-1.8 9.2a1 1 0 0 1-1 .8H5.8a1 1 0 0 1-1-.8L3 10zM8 10l3-6M16 10l-3-6M9 14v2.5M15 14v2.5',
  dining: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7v3H17',
  transport:
    'M3 12.5l1.8-5A2 2 0 0 1 6.7 6h10.6a2 2 0 0 1 1.9 1.5l1.8 5V17H3v-4.5zM3 12.5h18M6.5 17v2.5M17.5 17v2.5M7 14.8v.1M17 14.8v.1',
  shopping: 'M5 8h14l-1 13H6L5 8zM9 8V6.5a3 3 0 0 1 6 0V8',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  bills: 'M13 2.5L5 13h6l-1 8.5L18 11h-6l1-8.5z',
  // A play button inside a renewing loop: media that bills again. Not 'repeat', so the two stay apart in a list.
  subscriptions: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v3.5H16M10.5 9.5v5l4-2.5-4-2.5z',
  health: 'M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z',
  entertainment:
    'M4 7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v3a2 2 0 0 0 0 4v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3a2 2 0 0 0 0-4V7zM14.5 6v2M14.5 11v2M14.5 16v2',
  travel: 'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12.5h18',
  other: `${circle(12, 12, 9)}M8 12v.1M12 12v.1M16 12v.1`,
  income: 'M12 3v11M7.5 9.5L12 14l4.5-4.5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  savings:
    'M6 6h12M7 6v1.5a1 1 0 0 1-.5.9A4.5 4.5 0 0 0 4.5 12v6a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6a4.5 4.5 0 0 0-2-3.6 1 1 0 0 1-.5-.9V6M12 11v5M9.5 13.5h5',
  debt: 'M3 7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7zM3 10h18M7 14.5h4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  'arrow-up': 'M12 19V5M6 11l6-6 6 6',
  'arrow-down': 'M12 5v14M6 13l6 6 6-6',
  'sort-up': 'M8 15l4-4 4 4',
  'sort-down': 'M8 9l4 4 4-4',
  'sort-none': 'M8 10l4-4 4 4M8 14l4 4 4-4',
  filter: 'M4 5h16l-6 7.5V19l-4 1.5v-8L4 5z',
  bank: 'M3 9.5L12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18',
  upload: 'M12 16V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  download: 'M12 4v12M7 11l5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5M9 13h6M9 17h4',
  key: `${circle(8, 14, 4)}M11 11l8-8M16 6l3 3M14 8l2 2`,
  stop: 'M7.5 6.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
} satisfies Record<string, string>

export type IconName = keyof typeof PATHS

type IconProps = {
  name: IconName
  className?: string
  /** Give the icon a name for screen readers; omit for decorative icons. */
  title?: string
}

export function Icon({ name, className = 'size-5', title }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  )
}

/** Chip backgrounds per tint, written out whole so Tailwind finds every class. */
const TINT_BG: Record<CategoryTint, string> = {
  peach: 'bg-tint-peach',
  powder: 'bg-tint-powder',
  cream: 'bg-tint-cream',
  mint: 'bg-tint-mint',
  periwinkle: 'bg-tint-periwinkle',
  pistachio: 'bg-tint-pistachio',
  neutral: 'bg-surface',
}

/**
 * A category's icon on a soft pastel chip, used in lists and tables. Ink
 * strokes keep the icon legible on every tint. The label beside the chip
 * always names the category, so the tint only groups; it never informs alone.
 */
export function CategoryIcon({ category, className = 'size-9' }: { category: Category; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-control text-ink ${TINT_BG[CATEGORY_TINT[category]]} ${className}`}
    >
      <Icon name={category} className="size-[55%]" />
    </span>
  )
}
