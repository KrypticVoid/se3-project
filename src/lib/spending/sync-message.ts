import { ApiError } from '~/lib/api'

const SYNC_FAILED = 'Couldn’t reach your bank just now. Showing what’s on this device.'

/** The live bank isn't set up, or not switched on for this account: say that, not "try again later". */
const NOT_SET_UP = new Set(['bank_unavailable', 'feature_off'])

/** The line beside the dashboard when the bank couldn't be read this time. */
export const syncMessage = (error: Error) =>
  error instanceof ApiError && NOT_SET_UP.has(error.code) ? `${error.message} Showing what’s on this device.` : SYNC_FAILED
