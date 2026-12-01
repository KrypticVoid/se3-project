import { Icon } from '~/components/ui/Icon'
import { FoundTransactions } from './FoundTransactions'
import { toolLine, type ToolPart } from './tool-line'

export function ToolActivity({ part }: { part: ToolPart }) {
  const line = toolLine(part)
  if (!line) return null
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs text-foreground-muted">
        <Icon name={line.icon} className={`size-3.5 shrink-0 ${line.busy ? 'animate-pulse' : ''}`} />
        {line.text}
      </p>
      {part.name === 'find_transactions' && part.output !== undefined && <FoundTransactions input={part.input} output={part.output} />}
    </>
  )
}
