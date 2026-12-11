Mock **bank** API, answered **inside the page**. `src/lib/api.ts` sends the bank's routes (`isMocked` in
`src/lib/mocking.ts`) to `bankFetch`, which loads this folder on first use and answers through a small router
(`router.ts`), with no network and no service worker. Sign-in is real: `/api/auth/*` goes to the server
(`src/server`), and so do the account backup (`/api/backup`), feature flags (`/api/flags`), analytics settings
(`/api/analytics`), Ask ORORA (`/api/chat`), and ORORA's read and statement sorting (`/api/ai/*`). The mock bank
serves whoever is signed in on the page.

- **Simulated or live:** this is the bank for every account unless the `live-bank` flag is on for it (never the
  demo account). Then `bankFetch` sends the same routes to ORORA's server under `/api/bank/`, which passes
  them to the real bank API (`src/server/bank.server.ts`). The routes and shapes below are that API's contract.
- **When it runs:** in `pnpm dev` and in production builds, because the bank is mocked. Build with
  `VITE_MOCK_BANK=false` once a real bank API exists: none of this code ships, and the bank's routes go to the
  network. (The old name, `VITE_ENABLE_MSW`, still works.)
- **Why not MSW:** MSW served this through a service worker until December 2026. The handlers only ever needed
  routing, so `router.ts` (about 40 lines, the same `http.get(path, ({ request, params }) => …)` shape) replaced it:
  the chunk a dashboard downloads went from 422 kB (162 kB gzipped) to 17 kB (6 kB), and no worker sits in front
  of every request. `releaseOldMockWorker` (in `src/client.tsx`) unregisters the worker browsers registered before.
- **Demo account:** `demo@orora.test` / `orora-demo-1` (see `src/lib/demo.ts`), created by the
  server. The sign-in form has a "Use demo account" shortcut while mocks are on.
- **Data:** bank connections, and which ORORA Bank accounts are linked, persist in `localStorage`
  under `orora.mock.bank` (per device). To start fresh, clear site data or call `resetMockDb()` from `db.ts`.
- **ORORA Bank** (`orora.ts`) is a connection like any other (`con_orora`): its accounts can be
  chosen, and it can be removed and connected again. The demo account and accounts created before
  2 Dec 2026 (just after the release that made it removable) start with it linked to every ORORA
  account; newer accounts start with no bank at all.
- **Transactions** (`bank.ts`) are generated, not stored: a seeded generator produces the
  same history for the same user and day, with South African merchants, debit orders,
  payday on the 25th, and a few planted stories for the insights (a Netflix price rise,
  a cancelled Showmax, eating out creeping up, Black Friday and December spikes).
  `bank.ts` has no HTTP in it (the route is `transactions.ts`), so ORORA's MCP server
  (`src/mcp`) runs the same generator in Node.
- **Adding endpoints:** write handlers with `http` from `router.ts` next to `handlers.ts`, and spread them into
  `handlers`. Answer with `json(...)` (Safari only has `Response.json` from 17).
  Validate request bodies with the shared zod schemas in `src/lib` so mock and client stay in sync.

Mocked endpoints (≈150 ms simulated latency; 300 ms for transactions):

| Method | Path                 | Success            | Errors                                  |
| ------ | -------------------- | ------------------ | --------------------------------------- |
| GET    | `/api/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD` | 200 `{transactions,accounts}` (capped to 25 months, never future; only linked accounts, ORORA Bank's included; empty with no bank) | 400 `validation_error`, 401 `unauthorized` |
| GET    | `/api/institutions`  | 200 `{institutions}` (ORORA Bank first while it isn't linked) | 401          |
| GET/POST | `/api/connections` | 200 `{connections}` (ORORA Bank first while linked) / 201 `{connection}` (pending consent) | 400, 401, 403 `identity_required` (POST, until verified) |
| POST   | `/api/connections/:id/approve` | 200 `{connection}` (simulated approval at the bank; offers accounts) | 404 |
| PATCH  | `/api/connections/:id` | 200 `{connection}` (body `{linkedAccountIds}`, at least one; works for `con_orora`) | 400, 404 |
| POST   | `/api/connections/:id/renew` | 200 `{connection}` (another 90 days; `con_orora` never expires) | 404  |
| DELETE | `/api/connections/:id` | 204 (revoke; `con_orora` unlinks ORORA Bank) | —                            |
| POST   | `/api/statements`    | 200 `{statement}` (multipart `file`; CSV and OFX parsed for real, PDF simulated) | 400, 413, 415, 422 |
| GET    | `/api/identity`      | 200 `{identity}`: `status` `none` or `verified` (verified too for anyone with a bank already linked, like the demo) | 401 |
| POST   | `/api/identity`      | 200 `{identity}` (body: `identitySubmissionSchema` in `src/lib/identity/schema.ts`; ≈1.2 s, every check passes) | 400, 401 |

Connecting a bank never asks for banking credentials: approval is simulated as the bank-side step of an
open-banking consent flow.

**Identity (FICA):** a bank links only people it has verified, so a first link asks for an SA ID number or a
passport, a home address, a mobile number and four declarations (where the money comes from, tax residency
elsewhere for FATCA/CRS, a prominent public role, consent). The form checks what it can in the browser (an ID
number's date, citizenship digit and Luhn check digit; a passport's expiry; an SA mobile number; a 4-digit postal
code). The details go to the bank only: this mock keeps the status, a reference and the document number's last
three characters, never the rest. ORORA's server keeps none of it: for a live bank it passes the request straight
through `/api/bank/identity` without storing or logging it. A bank that answers 404 here doesn't ask, and linking
goes ahead.

Amounts are integer cents: negative for money out, positive for money in.
