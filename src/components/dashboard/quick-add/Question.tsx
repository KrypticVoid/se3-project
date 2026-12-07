import type { ReactNode } from 'react'
import { FOCUS_HERE } from './step-focus'

const QUESTION = 'block font-display text-[1.5rem] leading-snug font-normal text-balance text-ink sm:text-[1.625rem]'

/** `focus`: the question takes focus on arrival, as a ring on an option would look like an answer. */
export function Question({ id, htmlFor, focus = false, children }: { id: string; htmlFor?: string; focus?: boolean; children: ReactNode }) {
  return htmlFor ? (
    <label id={id} htmlFor={htmlFor} className={QUESTION}>
      {children}
    </label>
  ) : (
    <h3 id={id} className={`${QUESTION} outline-none`} {...(focus ? { ...FOCUS_HERE, tabIndex: -1 } : {})}>
      {children}
    </h3>
  )
}
