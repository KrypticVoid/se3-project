import type { ReactNode } from 'react'

export function DetailLead({ children }: { children: ReactNode }) {
  return <p className="mt-2 max-w-xl text-md leading-relaxed text-foreground-secondary lg:short:mt-1.5">{children}</p>
}
