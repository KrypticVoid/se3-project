import * as messages from '~/paraglide/messages.js'

/** The error's own message (ApiError messages are written for people), else the fallback. */
export const errorText = (error: unknown, fallback: string = messages.error_generic()) =>
  error instanceof Error && error.message ? error.message : fallback
