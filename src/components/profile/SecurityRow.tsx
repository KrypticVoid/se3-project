import type { ReactNode } from 'react'

export function SecurityRow({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-ink">{title}</p>
        {detail && <p className="text-foreground-secondary">{detail}</p>}
      </div>
      {children}
    </li>
  )
}
