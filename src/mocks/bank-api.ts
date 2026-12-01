import { handlers } from './handlers'
import { createRouter } from './router'

/** The mock bank's API: answers a request in the page, or null when it has no such route. */
export const answer = createRouter(handlers)
