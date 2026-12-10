import { bankingHandlers } from './banking'
import { identityHandlers } from './identity'
import { transactionHandlers } from './transactions'

// Sign-in is real (src/server, /api/auth/*): only the bank is mocked.
export const handlers = [...transactionHandlers, ...bankingHandlers, ...identityHandlers]
