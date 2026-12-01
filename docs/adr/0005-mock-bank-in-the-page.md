# 5. Answer the mock bank inside the page, not through a service worker

- **Status:** accepted (replaces the MSW setup from 26 Nov 2026)
- **Date:** 2026-12-01
- **Code:** `src/mocks/router.ts`, `src/lib/mocking.ts`, `src/mocks/README.md`

## Context

There is no real bank API yet, so the bank (connections, consent, accounts, transactions, statement
uploads) is simulated in the browser, in production too. It was built on MSW, which registers a service
worker that intercepts `fetch` and answers matching requests.

The review noted that the default Docker build ships the mock bank. Measured, the chunk every dashboard
visit downloaded was **422 kB (162 kB gzipped)**, almost all of it MSW, plus a service worker sitting in front of
every request on the site. The server bundle also carried MSW and its interceptors (about 750 kB) without
ever running them.

The handlers only use routing: method, path, `:id` parameters, a JSON or multipart body in, and a JSON
response out.

## Decision

- `router.ts` (about 40 lines) gives handlers the same shape as MSW's,
  `http.get(path, ({ request, params }) => Response)`, and `createRouter()` dispatches on method and path.
- `src/lib/api.ts` sends the bank's routes to `bankFetch`, which loads the mock bank on first use and
  answers in the page. It honours `AbortSignal` like `fetch`, so a sign-out still stops requests in flight.
- `VITE_MOCK_BANK=false` (formerly `VITE_ENABLE_MSW`) constant-folds the mock bank out of the bundle, and the
  bank's routes go to the network: that's the switch for when a real bank API exists.
- Browsers that registered MSW's worker unregister it on their next visit (`releaseOldMockWorker`), and the
  CSP's `worker-src` is now `'none'`.
- Separately, browser-only dynamic imports (PostHog's browser library, the chat client) check
  `import.meta.env.SSR`, so the server bundle drops them.

## Consequences

- The mock bank chunk is **17 kB (6 kB gzipped)**, down 96%. The server output went from 5.91 MB to
  4.45 MB, and public assets from 2.04 MB to 1.62 MB.
- Mocked requests no longer appear in the browser's network panel, because they never touch the network. The
  mock bank logs nothing either. To watch them, set a breakpoint in `bankFetch`.
- The router is the project's own code to maintain. It's small, has unit tests, and two E2E journeys
  (connect and remove a bank, import a statement) go through every kind of request it answers.

## Alternatives considered

- **Keep MSW and build with `VITE_ENABLE_MSW=false`.** That would leave no bank at all.
- **Move the mock bank to the server.** It would be smaller for the browser, but generated "bank data" would
  then come from ORORA's server, which blurs the privacy story (the server never sees transactions) and
  costs the free instance CPU.
- **MSW's `getResponse()` without the worker.** It drops the worker but keeps most of MSW's weight.
