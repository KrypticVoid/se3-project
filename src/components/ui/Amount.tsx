import { formatSignedMoney } from '~/lib/money'

type AmountProps = {
  cents: number
  /** `display` is the big figure heading a transaction's sheet; `text` matches the text around it. */
  size?: 'text' | 'display'
  /** A table cell can be the amount itself, keeping the column's padding and alignment. */
  as?: 'span' | 'p' | 'td'
  className?: string
}

const SIZE = {
  text: '',
  display: 'font-display text-4xl leading-tight font-normal tracking-tight',
}

/** An amount with its sign, +R 450,00 or −R 120,00, in the success colour when money came in. */
export function Amount({ cents, size = 'text', as: Tag = 'span', className = '' }: AmountProps) {
  return <Tag className={`num ${SIZE[size]} ${cents > 0 ? 'text-success-text' : 'text-ink'} ${className}`}>{formatSignedMoney(cents)}</Tag>
}
