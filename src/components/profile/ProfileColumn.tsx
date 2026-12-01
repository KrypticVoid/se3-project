import type { ReactNode } from 'react'

/** A column that scrolls inside itself, so the page never does. */
export function ProfileColumn({ label, divided = true, children }: { label: string; divided?: boolean; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="scroll-area min-h-0">
      <div className={`flex min-h-full flex-col ${divided ? 'divide-y divide-border-light' : ''}`}>{children}</div>
    </div>
  )
}
