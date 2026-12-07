/** What went wrong, in words, from the HTTP status the chat client reports. */
export function problemText(error: Error) {
  const status = (error as { status?: unknown }).status
  if (status === 401) return 'Your session has ended. Sign in again to keep asking.'
  if (status === 403) return 'Ask ORORA isn’t switched on for your account.'
  if (status === 413) return 'This conversation has grown long. Start a new chat to keep going.'
  if (status === 429) return 'Ask ORORA has answered a lot today. Try again later.'
  if (status === 503) return 'Ask ORORA isn’t switched on for this server.'
  return 'Ask ORORA couldn’t answer just now. Try again in a moment.'
}
