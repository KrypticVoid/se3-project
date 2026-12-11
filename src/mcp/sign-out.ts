import * as messages from '~/paraglide/messages.js'
import { signOut } from './session'

// pnpm mcp:sign-out: ends the session on ORORA's server and removes the saved copy.
const SAID = { ended: messages.mcp_signed_out_now, unreachable: messages.mcp_signed_out_unreachable, none: messages.mcp_nothing_to_sign_out }
console.log(SAID[await signOut()]())
