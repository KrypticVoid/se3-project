import { useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** A recovery code, shown once, with ways to keep it; `explain` adds why it matters. */
export function RecoveryCodePanel({ code, email, explain = true }: { code: string; email: string; explain?: boolean }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  function download() {
    const text = [
      messages.recovery_code_file_title(),
      '',
      messages.recovery_code_file_account({ email }),
      messages.recovery_code_file_code({ code }),
      messages.recovery_code_file_made({ date: new Date().toLocaleString() }),
      '',
      messages.recovery_code_file_how(),
      messages.recovery_code_file_keep(),
    ].join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    link.download = 'orora-recovery-code.txt'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="flex flex-col gap-3">
      {explain && (
        <p className="text-sm text-foreground-secondary">{messages.recovery_code_explain()}</p>
      )}
      <p
        className="rounded-control border border-border bg-surface px-3 py-3 text-center font-mono text-md tracking-wide text-ink select-all [overflow-wrap:anywhere] sm:px-4 sm:text-lg sm:tracking-wider"
        aria-label={messages.recovery_code_label()}
      >
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className="btn btn-secondary px-3 text-sm">
          <Icon name={copied ? 'check' : 'copy'} className="size-4" />
          {copied ? messages.common_copied() : messages.common_copy()}
        </button>
        <button type="button" onClick={download} className="btn btn-secondary px-3 text-sm">
          <Icon name="download" className="size-4" />
          {messages.common_download()}
        </button>
      </div>
      {explain && (
        <p className="text-xs text-foreground-muted">{messages.recovery_code_keep_safe()}</p>
      )}
    </div>
  )
}
