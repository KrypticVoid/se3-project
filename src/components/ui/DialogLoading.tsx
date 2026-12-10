import * as messages from '~/paraglide/messages.js'

/** While a dialog's flow downloads. Held back a moment, so a quick load never flashes. */
export function DialogLoading() {
  return (
    <p role="status" className="animate-settle py-10 text-center text-sm text-foreground-muted [animation-delay:300ms]">
      {messages.ui_dialog_loading()}
    </p>
  )
}
