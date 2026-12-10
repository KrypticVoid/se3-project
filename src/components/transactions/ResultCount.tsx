import { useEffect, useState } from 'react'
import { formatCount } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'

/** Announces the number of results once typing settles, not on every keystroke. */
export function ResultCount({ count }: { count: number }) {
  const [announced, setAnnounced] = useState(count)
  useEffect(() => {
    const id = setTimeout(() => setAnnounced(count), 600)
    return () => clearTimeout(id)
  }, [count])
  return (
    <p className="sr-only" aria-live="polite">
      {messages.transactions_result_count({ count: announced, shown: formatCount(announced) })}
    </p>
  )
}
