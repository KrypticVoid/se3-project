import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'

export function AskNotice({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="mx-auto my-auto flex max-w-md flex-col items-center px-6 py-10 text-center">
      <Illustration name="compass" className="w-28" />
      <h2 className="mt-3 font-display text-xl font-normal text-ink">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {action}
        <Link to="/dashboard" search={(previous) => ({ period: previous.period })} className={`btn px-5 ${action ? 'btn-ghost' : 'btn-secondary'}`}>
          {messages.ai_notice_back()}
        </Link>
      </div>
    </div>
  )
}
