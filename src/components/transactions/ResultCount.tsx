import { useEffect, useState } from 'react'
import { formatCount } from '~/lib/money'

/** Announces the number of results once typing settles, not on every keystroke. */
export function ResultCount({ count }: { count: number }) {
  const [announced, setAnnounced] = useState(count)
  useEffect(() => {
    const id = setTimeout(() => setAnnounced(count), 600)
    return () => clearTimeout(id)
  }, [count])
  return (
    <p className="sr-only" aria-live="polite">
      {formatCount(announced)} {announced === 1 ? 'transaction' : 'transactions'} found
    </p>
  )
}
