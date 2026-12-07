import type { ReactNode } from 'react'

export function DetailHero({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'over' }) {
  return (
    <p
      className={`mt-5 font-display text-[2.5rem] leading-[1.05] font-normal tracking-tight lg:text-[2.75rem] lg:short:mt-3 lg:short:text-[2.25rem] ${
        tone === 'over' ? 'text-danger-text' : 'text-ink'
      }`}
    >
      {children}
    </p>
  )
}
