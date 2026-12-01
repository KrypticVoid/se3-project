import { useState } from 'react'
import { Icon } from '~/components/ui/Icon'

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
      'ORORA recovery code',
      '',
      `Account: ${email}`,
      `Code:    ${code}`,
      `Made:    ${new Date().toLocaleString()}`,
      '',
      'If you forget your password, choose "Forgot your password?" when you sign in and enter this code.',
      'Keep it somewhere safe and private, like a password manager. Anyone with it and your email can reset your password.',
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
        <p className="text-sm text-foreground-secondary">
          Your data is locked with your password, and nobody at ORORA can unlock it or reset it for you. If you forget your
          password, this code is the only way back in.
        </p>
      )}
      <p
        className="rounded-control border border-border bg-surface px-3 py-3 text-center font-mono text-md tracking-wide text-ink select-all [overflow-wrap:anywhere] sm:px-4 sm:text-lg sm:tracking-wider"
        aria-label="Your recovery code"
      >
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className="btn btn-secondary px-3 text-sm">
          <Icon name={copied ? 'check' : 'copy'} className="size-4" />
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" onClick={download} className="btn btn-secondary px-3 text-sm">
          <Icon name="download" className="size-4" />
          Download
        </button>
      </div>
      {explain && (
        <p className="text-xs text-foreground-muted">Keep it somewhere safe and private, like a password manager. It won’t be shown again.</p>
      )}
    </div>
  )
}
