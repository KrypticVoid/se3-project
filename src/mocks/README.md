Mock API powered by [MSW](https://mswjs.io). `src/client.tsx` starts the service worker
(`public/mockServiceWorker.js`) before hydration, so every browser `fetch` to a mocked
route is answered here instead of the network. Server functions (`/_serverFn/…`) have no
handler and go through to the real Start server.

- **When it runs:** in `pnpm dev` and in production builds, because the backend is mocked. Build with
  `VITE_ENABLE_MSW=false` once a real API exists and none of this code ships.
- **Demo account:** `demo@orora.test` / `orora-demo-1` (see `fixtures.ts`). The sign-in
  form has a "Use demo account" shortcut while mocks are on.
- **Data:** users and sessions persist in `localStorage` under `orora.mock.db`. To start
  fresh, clear site data or call `resetMockDb()` from `db.ts`.
- **Transactions** (`bank.ts`) are generated, not stored: a seeded generator produces the
  same history for the same user and day, with South African merchants, debit orders,
  payday on the 25th, and a few planted stories for the insights (a Netflix price rise,
  a cancelled Showmax, eating out creeping up, Black Friday and December spikes).
- **Adding endpoints:** write handlers next to `handlers.ts` and spread them into `handlers`.
  Validate request bodies with the shared zod schemas in `src/lib` so mock and client stay in sync.

Mocked endpoints (≈450 ms simulated latency):

| Method | Path                 | Success            | Errors                                  |
| ------ | -------------------- | ------------------ | --------------------------------------- |
| POST   | `/api/auth/login`    | 200 `{token,user}` | 400 `validation_error`, 401 `invalid_credentials` |
| POST   | `/api/auth/register` | 201 `{token,user}` | 400 `validation_error`, 409 `email_taken` |
| GET    | `/api/auth/me`       | 200 `{user}`       | 401 `unauthorized`                       |
| POST   | `/api/auth/logout`   | 204                | —                                        |
| GET    | `/api/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD` | 200 `{transactions,accounts}` (capped to 25 months, never future) | 400 `validation_error`, 401 `unauthorized` |

Amounts are integer cents: negative for money out, positive for money in.

If you upgrade `msw`, run `pnpm exec msw init` to refresh the worker script.
