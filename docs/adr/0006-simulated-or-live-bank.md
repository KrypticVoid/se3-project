# 6. Switch between the simulated bank and a live one with a feature flag

- **Status:** accepted
- **Date:** 2026-12-01
- **Code:** `src/lib/bank-source.ts`, `src/lib/mocking.ts` (`bankFetch`), `src/server/bank.server.ts`,
  `src/lib/flags.ts` (`live-bank`)

## Context

There is no real bank API behind ORORA yet. The bank (institutions, consent, accounts, transactions,
statement uploads) is simulated inside the page (`src/mocks`, ADR 0005). That simulation is also the product's
demo: the Render deployment and the shared demo account run on it.

A real product would read accounts through an open-banking provider. The question is how to get from one to
the other without rewriting pages, without a separate build per mode, and without losing the demo on the way.
It should also be possible to try a live bank with a few accounts first.

## Decision

**One seam in the browser.** Every bank request (`isMocked` in `src/lib/mocking.ts`) goes through
`bankFetch`. Pages and clients (`src/lib/banking/client.ts`, `src/lib/spending/client.ts`) don't know which
bank answers.

**A feature flag decides, per account: `live-bank`** (default off), through the same OpenFeature setup as
every other flag (`src/server/flags.server.ts`):

| Source | When | Where requests go |
| --- | --- | --- |
| Simulated | Flag off (the default), the demo account always, and signed-out pages | Answered inside the page by `src/mocks` |
| Live | Flag on for the account | `ORORA's server /api/bank/*` → `BANK_API_URL` |

In production the flag lives in PostHog. It can be switched on for everyone, rolled out to a percentage of
accounts, or aimed at chosen emails, and the change applies within a minute with no redeploy. Without PostHog,
`ORORA_FLAGS=live-bank=on` switches it on for every account. The server enforces it: `/api/bank/*` refuses
accounts without the flag.

**The live path goes through ORORA's server** (`src/server/bank.server.ts`), not straight from the browser to
the provider:

- The provider's credentials (`BANK_API_KEY`) stay on the server. The request carries them as a bearer token,
  plus `X-ORORA-Account` so the provider (or an adapter in front of it) knows whose bank to read.
- The browser's cookies never leave; the bank API's cookies never reach the browser.
- It gets the same session check, CSRF check, rate limit and CSP origin as the rest of the API.
- Paths are checked against a strict pattern, so a request can't climb out of `BANK_API_URL`.
- Nothing is stored or logged. Transactions pass through on their way to the browser, which seals them like
  any others.

**The simulated bank is the contract.** The bank API answers the same routes, with the same shapes, as the
simulated one (`src/mocks/README.md` lists them, and the zod schemas in `src/lib` check every response either
way). A real provider sits behind a small adapter that speaks this contract. The end-to-end test does exactly
that with a stand-in (`e2e/fake-bank-api.mjs`).

**Until a bank API is set up**, `/api/bank/*` answers 503 `bank_unavailable`. A flagged account's dashboard
says "Live bank connections aren't set up on this server yet" and works from what's on the device.
`/api/health` reports `liveBank: ready | off`.

**Once live is permanent**, a build with `VITE_MOCK_BANK=false` leaves the simulated bank out of the bundle,
and every account uses the live one.

## Consequences

- Going live is configuration, not code: set `BANK_API_URL` and `BANK_API_KEY`, then switch `live-bank` on in
  PostHog for some accounts, then all. Switching it off goes back to the simulated bank just as fast.
- The demo keeps working throughout, because the demo account never uses the live bank.
- With the live bank, transactions pass through ORORA's server in transit (over TLS). The simulated bank never
  sends them anywhere. The server README's threat model says so.
- Connecting a bank is simulated as the bank-side approval step. With a real provider, that step becomes a
  redirect to the provider's consent page and back. The routes already model it (a connection starts
  `pending`, then is approved), but the redirect isn't built.
- Tests: `bank-source.test.ts` (which source, and the path mapping), `bank.test.ts` (the server passes requests
  on with the key and the account, keeps cookies and paths in, refuses the demo, unflagged and signed-out
  accounts, and reports an unset or unreachable bank API), and the `live-bank` E2E project. That project runs
  the same production build with the flag on and a stand-in bank API, and checks that a new account's
  transactions come from it while the demo stays simulated.

## Alternatives considered

- **Only the build-time switch (`VITE_MOCK_BANK`).** Changing source would need a new build and a deploy, and
  would apply to everyone at once, demo included. There'd be no gradual rollout and no quick way back.
- **The browser calling the provider directly.** The provider's credentials would be in the page, the
  provider would need CORS for ORORA's origin, and the server couldn't enforce who may use it.
- **Moving the simulated bank to the server too.** One code path, but generated bank data would then come
  from ORORA's server, and the free instance would do the work (ADR 0005).
