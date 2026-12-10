import { ApiError } from '~/lib/api'
import * as messages from '~/paraglide/messages.js'

/** The live bank isn't set up, or not switched on for this account: say that, not "try again later". */
const NOT_SET_UP = new Set(['bank_unavailable', 'feature_off'])

/** The line beside the dashboard when the bank couldn't be read this time. */
export const syncMessage = (error: Error) =>
  error instanceof ApiError && NOT_SET_UP.has(error.code) ? messages.shell_sync_error_not_set_up({ reason: error.message }) : messages.shell_sync_error()
