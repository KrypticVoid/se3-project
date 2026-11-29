Server-only boundary. `createServerFn` definitions live in `*.functions.ts` and secret or
crypto code in `*.server.ts`. Start strips server fn bodies from the client bundle, and the
`@tanstack/react-start/server-only` import makes accidental client imports fail at build time.

## The spending vault

| File | Role |
| --- | --- |
| `vault.server.ts` | Key derivation and sealing. HKDF-SHA256 derives a per-customer 256-bit key from the server secret and the user id. Records are deflated, then sealed with AES-256-GCM under a fresh 96-bit nonce, with additional authenticated data `"<userId>\|<slot>"` binding each envelope to its owner and slot (`month:2026-11`, `setting:budgets`, …). Each envelope records which key sealed it (`k`, the first 8 hex characters of the secret's SHA-256). |
| `spending.functions.ts` | RPC surface. `sealSync` seals a bank sync month by month. `changeBudgets` / `changeGoals` / `changeOverride` apply one change by id to the latest sealed list, so two tabs can't overwrite each other. `addManualTransaction` / `removeManualTransaction`, `importStatement` / `removeStatement`, `findDuplicates`, `exportTransactions` (CSV, with spreadsheet formulas defused), and `getDashboard` (opens every month and setting, and runs `src/lib/spending/insights.ts`). |
| `../start.ts` | Request middleware: security headers, a per-request CSP nonce (production builds), server functions answered only for this site's own pages (CSRF: 403 when `Sec-Fetch-Site` isn't same-origin, or, without it, when the `Origin`/`Referer` is another site), and an 8 MB cap on server-function bodies (411 without a length, 413 over it). Function middleware logs server-function errors on the server and sends the browser a plain message instead. |
| `../routes/api/health.ts` | `GET /api/health`: 200 when the vault is configured, 503 with the reason (never the secret) when it isn't. |

Sealed slots per customer: `month:YYYY-MM` (bank transactions, including linked accounts at other banks), and
`setting:accounts`, `setting:budgets`, `setting:goals`, `setting:overrides`, `setting:manual`, `setting:statements`.
Old `{ category: cents }` budgets are migrated on read. Limits: 26 months per request, 20 000 of the customer's own
transactions, 1.5 MB per envelope; going over answers `{ ok: false, reason: 'full' }`.

### Secrets and rotation

- `ORORA_VAULT_SECRET` is required in production: at least 32 characters, and not the `.env.example` placeholder.
  `pnpm dev` falls back to a development secret when it's unset. Generate one with `openssl rand -base64 48`.
- To rotate, move the current value into `ORORA_VAULT_PREVIOUS_SECRETS` (comma-separated) and set a new one.
  Envelopes name their key, so old data still opens and is re-sealed under the new key the next time it's saved.
  Remove a previous secret only once nothing sealed under it remains.
- Keys are derived per call and never cached, so a secret only lives in the process environment.

How a transaction moves budgets and goals (`countsToward` and `goalEffect` in `insights.ts`):

| Added as | Stored as | Effect |
| --- | --- | --- |
| Spent | negative amount, spending category | counts towards every active budget for its category, plus one it was assigned to; on a card linked to a debt goal, adds to that debt |
| Received | positive amount, `income` | money in; optionally adds to a savings goal |
| Saved: put in / took out | `savings`, negative / positive | savings goal up / down; never counted as spending or income |
| Debt: paid off / borrowed | `debt`, negative / positive | debt goal down / up; never counted as spending or income |

Data flow:

```
bank API (MSW) ──plaintext──▶ sealSync ──envelopes──▶ IndexedDB (src/lib/vault-db.ts)
IndexedDB ──envelopes──▶ getDashboard ──view model──▶ React state (memory only)
```

The browser never holds a key and never writes plaintext transactions to storage. If a month
fails authentication (tampered, swapped, or sealed under a secret that's no longer configured)
the functions answer `{ ok: false, reason: 'unreadable' }` and the client re-syncs from the bank.
Settings are opened one by one: an unreadable setting is left out and named in `lost`, the
dashboard shows a notice, and nothing is overwritten.

**Not handled here:** rate limiting belongs at the proxy or load balancer in front of the server.

**Trust seam:** the mock auth API runs inside the browser (MSW), so the server can't verify
its session tokens and takes `userId` from the request. With a real auth backend, verify the
session in a request middleware, put the user id on `context`, and remove `userId` from the
function inputs.
