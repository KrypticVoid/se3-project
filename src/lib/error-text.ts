/** The error's own message (ApiError messages are written for people), else the fallback. */
export const errorText = (error: unknown, fallback = 'Something went wrong. Please try again.') =>
  error instanceof Error && error.message ? error.message : fallback
