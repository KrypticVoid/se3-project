// A stand-in for a real bank API, for the live-bank end-to-end test: one account, one purchase today.
// ORORA's server passes /api/bank/* here when the live-bank flag is on (src/server/bank.server.ts).
import { createServer } from 'node:http'

const PORT = Number(process.env.FAKE_BANK_PORT ?? 3201)
const today = new Date().toISOString().slice(0, 10)

const routes = {
  'GET /v1/transactions': () => ({
    accounts: [{ id: 'acc_live_1', name: 'Live cheque', kind: 'cheque', mask: '1234', balance: 250_000, institution: 'Live Bank', origin: 'connected' }],
    transactions: [
      { id: 'tx_live_1', date: today, merchant: 'Live Bank Coffee', description: 'Card purchase', category: 'dining', amount: -4_500, accountId: 'acc_live_1', source: 'bank' },
    ],
  }),
  'GET /v1/institutions': () => ({ institutions: [] }),
  'GET /v1/connections': () => ({ connections: [] }),
}

createServer((req, res) => {
  const path = (req.url ?? '').split('?')[0]
  const route = routes[`${req.method} ${path}`]
  // The bank API only answers ORORA's server, which signs every request with its key.
  const authorised = req.headers.authorization === `Bearer ${process.env.FAKE_BANK_KEY ?? 'e2e-bank-key'}`
  const [status, body] = !authorised
    ? [401, { error: { code: 'unauthorized', message: 'Unknown client.' } }]
    : route
      ? [200, route()]
      : [404, { error: { code: 'not_found', message: 'Not found.' } }]
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}).listen(PORT, '127.0.0.1', () => console.log(`fake bank API on http://127.0.0.1:${PORT}/v1`))
