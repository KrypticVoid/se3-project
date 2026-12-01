import type { ReactNode } from 'react'

export function DialogBody({ children }: { children: ReactNode }) {
  return <div className="scroll-area min-h-0 flex-1 px-5 py-4">{children}</div>
}
