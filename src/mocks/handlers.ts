import { bankHandlers } from './bank'
import { bankingHandlers } from './banking'
import { identityHandlers } from './identity'

// Sign-in is real (src/server, /api/auth/*): only the bank is mocked.
export const handlers = [...bankHandlers, ...bankingHandlers, ...identityHandlers]
