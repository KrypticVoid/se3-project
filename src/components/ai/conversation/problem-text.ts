import * as messages from '~/paraglide/messages.js'

/** What went wrong, in words, from the HTTP status the chat client reports. */
export function problemText(error: Error) {
  const status = (error as { status?: unknown }).status
  if (status === 401) return messages.ai_chat_error_session_ended()
  if (status === 403) return messages.ai_chat_error_account_off()
  if (status === 413) return messages.ai_chat_error_too_long()
  if (status === 429) return messages.ai_chat_error_busy()
  if (status === 503) return messages.ai_chat_error_server_off()
  return messages.ai_chat_error_generic()
}
