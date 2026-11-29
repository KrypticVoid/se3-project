import { useState, useSyncExternalStore } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import { recoveryNotice } from '~/lib/auth-client'

/**
 * A recovery code, shown once, with ways to keep it. It's the only way back in
 * if the password is forgotten: nobody at ORORA can reset it or read the data.
 */
export function RecoveryCodePanel({ code, email }: { code: string; email: string }) {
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
      <p className="text-sm text-foreground-secondary">
        Your data is locked with your password, and nobody at ORORA can unlock it or reset it for you. If you forget your
        password, this code is the only way back in.
      </p>
      <p
        className="rounded-control border border-border bg-surface px-4 py-3 text-center font-mono text-lg tracking-wider text-ink select-all"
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
      <p className="text-xs text-foreground-muted">
        Keep it somewhere safe and private, like a password manager. It won’t be shown again, but you can make a new one in
        Profile.
      </p>
    </div>
  )
}

/** Shown after creating an account or resetting a password, until the new code is saved. */
export function RecoveryCodeDialog({ email }: { email: string }) {
  const code = useSyncExternalStore(recoveryNotice.subscribe, recoveryNotice.getSnapshot, recoveryNotice.getServerSnapshot)
  const [saved, setSaved] = useState(false)
  return (
    <Dialog open={code !== null} onClose={() => recoveryNotice.dismiss()} title="Save your recovery code">
      {code && (
        <>
          <DialogBody>
            <RecoveryCodePanel code={code} email={email} />
            <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-4 accent-accent" />
              I’ve saved my recovery code
            </label>
          </DialogBody>
          <DialogFooter>
            <button type="button" disabled={!saved} onClick={() => recoveryNotice.dismiss()} className="btn btn-primary px-5">
              Continue
            </button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  )
}
