import type { Sentence } from '~/lib/spending/plan-words'

export function Verdict({ sentence }: { sentence: Sentence }) {
  return (
    <div className="mt-4 shrink-0 lg:mt-7 lg:short:mt-4">
      <p className="font-display text-[1.25rem] leading-snug font-normal text-ink lg:text-[1.375rem] lg:short:text-[1.1875rem]">{sentence.text}</p>
      {sentence.note && <p className="mt-1.5 text-sm text-foreground-secondary">{sentence.note}</p>}
    </div>
  )
}
