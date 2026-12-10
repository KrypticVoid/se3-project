import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { cachedAccount } from './account-source'
import { createOroraServer } from './server'

// Started by the agent's app over stdio: it listens on no port, so only that app can reach it.
await createOroraServer(cachedAccount()).connect(new StdioServerTransport())
