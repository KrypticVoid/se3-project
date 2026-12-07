Server-only boundary. Secret, database and crypto code lives in `*.server.ts`; the
`@tanstack/react-start/server-only` import makes accidental client imports fail at build time.

## What the server knows

The server holds **accounts, sessions and each account's sealed backup**. Customer data never reaches it in a
form it can read: everything is encrypted in the browser with a data key the server never has
(`src/lib/crypto`, `src/lib/spending/client.ts`).

- **Bank transactions** stay on each device. The bank is their source, so every device fetches them again.
  With the simulated bank they never leave the page; with the live bank (the `live-bank` flag) they pass
  through this server on their way from the bank API (`bank.server.ts`), and are never stored or logged.
- **The customer's own settings** are also kept in the account's **backup** (`backup-api.server.ts`), so they
  follow the customer to any device and survive a cleared browser: budgets, goals, category changes,
  transactions added by hand or imported, statements, `hidden` (the bank transactions they removed from ORORA,
  which every sync would otherwise bring back), `goalLinks` (transactions already in the list that they counted
  towards a goal, so nothing is counted twice) and `preferences` (their AI mode and its choices,
  `src/lib/ai/mode.ts`). The backup holds the same AES-256-GCM envelopes the device does, each bound to its
  account and setting, so the server can't tell what's in any of them, preferences included.

| The server stores | It never sees |
| --- | --- |
| Name, email, when the account was made | The password or the recovery code |
| Setup: when the recovery code was confirmed as kept, when the welcome was finished | Which way the person chose to start (a bank, a statement, nothing) |
| A peppered scrypt hash of the **auth key** (derived from the password in the browser) | The **wrap key** (the other half of that derivation) |
| The data key **wrapped by the password**, and **wrapped by the recovery code** | The data key itself |
| Sessions: SHA-256 of the cookie token, and a per-session **device key** | |
| The backup: one sealed envelope per setting, its version and when it changed | What's in it (it learns only a rounded size, padded with Padmé, and when things change) |

A copy of the database therefore can't sign anyone in (hashes, peppered with a secret that isn't in it) and
can't read anyone's data (the backup is ciphertext, and the wrapped keys need the password or recovery code).

**ORORA's AI is the one exception, and only when the customer uses it.** Three features send summaries
through this server to Anthropic's Claude; none of them stores anything here or logs content. All three need the
`ask-orora` flag for the account and the customer's own AI mode switch on (Profile, the Ask page or the account
menu), which turns all of them off at once:

- **Ask ORORA** (`chat.server.ts`), the Ask page. The model gets tool definitions only
  (`src/lib/ai/tools.ts`); when it calls one, the browser answers from the data it has decrypted
  (`src/hooks/useChatTools.ts`), and that one short answer (totals, a category list, a few matching
  transactions) goes to Anthropic. The conversation lives in the page's memory and ends on reload. The page
  says so under the composer.
- **ORORA's read** (`ai-tasks.server.ts`, `/api/ai/read`), on the overview, only after the customer says yes
  to it (kept with their AI mode, sealed in the backup): the period's summary (totals, categories, top
  merchants, budgets, goals, recurring payments) for a written headline and notes. The browser keeps each
  read in memory, so the same data isn't read twice in a visit.
- **Sorting statements** (`ai-tasks.server.ts`, `/api/ai/classify`), when the customer presses "Sort with
  AI" or has chosen to always: one line per merchant ORORA hasn't seen before (the bank's text with runs of
  four or more digits hidden, and the amount), plus up to 40 of their own merchant-to-category choices as
  examples. Nothing is saved until they import the reviewed statement.

## Files

| File | Role |
| --- | --- |
| `auth-api.server.ts` | `/api/auth/*` (served by `src/routes/api/auth/$.ts`): prelogin, register, login, logout, me (GET/PATCH/DELETE), session, activity, events, password, sessions, sessions/revoke-others, recovery/start, recovery/finish, recovery/rotate, setup. Creates the demo account on first use. |
| `session-events.server.ts`, `session-bus.postgres.server.ts` | Telling a device at once that its session ended (see "Signing out other devices" below): the hub the handlers announce ended sessions to, the reasons remembered for a day, and the `GET /api/auth/events` stream. With Postgres, announcements also go to every other instance over `LISTEN/NOTIFY` (`docs/adr/0003-session-events-across-instances.md`). |
| `auth.server.ts` | Hashing auth keys (scrypt N=2^12 over an HMAC with the server secret; older N=2^14 hashes are re-made at sign-in), sessions (15 minutes idle, 12 hours at most), and the session cookie (ends when the browser closes). |
| `backup-api.server.ts` | `/api/backup` (served by `src/routes/api/backup.ts`). GET returns each setting's version and the sealed copies that differ from the device's (`?have=budgets.3,…`); PUT saves one or more settings, all or none, each from the version it was made from, and answers 409 with the current copies when another device saved first (the browser makes its change again on top: `src/lib/spending/backup.ts`). Needs a session; 600 requests an hour per account; envelopes are validated and capped at about 1.5 MB each. None for the demo account. |
| `store.server.ts` | Accounts database: Postgres when `DATABASE_URL` is set, otherwise SQLite (`node:sqlite`) at `ORORA_DATA_DIR/accounts.db` (default `.data/`). Same SQL, one interface. Columns added since the first release (`recovery_saved_at`, `started_at`) are added on start, once, with existing rows backfilled. The SQLite half is tested in `auth.test.ts`; the Postgres half in `store.postgres.test.ts`, which runs only with `ORORA_TEST_DATABASE_URL` set. |
| `rate-limit.server.ts`, `rate-limit.postgres.server.ts` | Fixed-window limits, **shared by every instance through Postgres** when `DATABASE_URL` is set (one atomic upsert per check on an `UNLOGGED` table, so a deploy or restart forgets nothing) and kept in memory with SQLite (one server). If Postgres can't be reached, each instance counts on its own until it answers. 10 wrong passwords or recovery codes per account and address per 15 minutes (so one address can't lock anyone out elsewhere), 100 per account an hour from all addresses together, 40 sign-in attempts and 300 auth requests per address, 5 new accounts per address an hour. An email without an account gets the same answers and limits; the shared demo account, whose password is public, is never locked. |
| `bank.server.ts` | `/api/bank/*` (served by `src/routes/api/bank/$.ts`), the live bank: for a signed-in account with the `live-bank` flag on (never the demo), passes the request to `BANK_API_URL` with `BANK_API_KEY` as a bearer token and the account id in `X-ORORA-Account`. The browser's cookies never go, the bank API's never come back, paths can't leave `BANK_API_URL`, bodies are capped at 6 MB and calls at 20 s. 503 `bank_unavailable` until it's set up; 502 when it doesn't answer. See `docs/adr/0006-simulated-or-live-bank.md`. |
| `body.server.ts` | Reads request bodies up to a byte limit, counting while reading, so a body sent without a length can't make the server hold more; API writes must say `application/json`. |
| `keep-awake.server.ts` | On Render, visits the site's own public `/api/health` every 10 minutes so the free plan never puts it to sleep (about 730 of the 750 free hours a month). Started by the first request; `ORORA_KEEP_AWAKE=false` turns it off. |
| `ai.server.ts` | What every AI request shares, with [TanStack AI](https://tanstack.com/ai) and its Anthropic adapter: a session, the `ask-orora` flag on for that account (403 otherwise) and `ANTHROPIC_API_KEY` (503 without); the model is `ORORA_AI_MODEL` (default `claude-opus-5-5`, low effort, Anthropic's refusal fallbacks on). Limits a day, counted per request to the model across all three features: 80 per account, 120 per address, and `ORORA_AI_DAILY_LIMIT` (600) for the whole server. |
| `chat.server.ts` | `/api/chat` (served by `src/routes/api/chat.ts`), Ask ORORA. GET says whether a model is set up; POST runs one turn (at most 4 096 output tokens) and streams it as server-sent events. Conversations over 60 messages or 200 kB are turned away. Provider errors are logged here and reach the browser as a plain "failed". |
| `ai-tasks.server.ts` | `POST /api/ai/read` and `POST /api/ai/classify` (served by `src/routes/api/ai/`): one model call each, answered in a fixed JSON shape (`src/lib/ai/read.ts`, `src/lib/ai/sorting.ts`) and trimmed before it's returned. Bodies are validated before anything is counted or sent: the read takes at most 48 kB, sorting at most 120 merchants. A failed call is a 502 with no provider details. |
| `chat-fake.server.ts` | `pnpm dev` with `ORORA_AI_FAKE=true`: a scripted stand-in for Claude that uses the same tools and answer shapes, so the chat, the read and statement sorting can be tried and tested without a key. Ignored in production. |
| `secret.server.ts` | `ORORA_VAULT_SECRET` (and previous secrets for rotation), the pepper for stored hashes. |
| `../start.ts` | Request middleware: security headers, a per-request CSP nonce (production builds), and CSRF checks for server functions and every `/api/` request that changes something (403 when `Sec-Fetch-Site` isn't same-origin, or, without it, when the `Origin`/`Referer` is another site). |
| `../routes/api/health.ts` | `GET /api/health`: 200 when the secret is usable and the accounts database answers; 503 with the reason (never a secret) otherwise. Also reports `ai: ready` or `off` (never which key), `liveBank: ready` or `off` (whether `BANK_API_URL` is set), `analytics: on` or `off`, and where feature flags come from: `{source: posthog, ready}` (ready is false until PostHog's rules arrive, e.g. with a wrong key) or `{source: environment, flags}`. |
| `flags.server.ts` | Feature flags with [OpenFeature](https://openfeature.dev) and PostHog's provider, or `ORORA_FLAGS` without PostHog (see below). `GET /api/flags` (served by `src/routes/api/flags.ts`) gives the browser its account's answers; `flagOn` checks one on the server. |
| `analytics.server.ts` | `GET /api/analytics` (served by `src/routes/api/analytics.ts`): where the browser sends analytics (PostHog's public project key and host), or `null` when it's off. Also adds that host to the CSP's `connect-src`. See "Analytics" below. |

## Feature flags

Features can be switched on and off without a code change, for everyone or for some accounts. The flags and
their defaults are in `src/lib/flags.ts`; the server decides with OpenFeature (`flags.server.ts`) and enforces
the answer, and the browser asks `/api/flags` what to show (`src/components/app/FlagsProvider.tsx`).

The rules live in [PostHog](https://posthog.com) (feature flags are free up to a million requests a month).
In its dashboard a flag can be switched on for everyone, rolled out to a percentage of accounts (a steady share,
by account id), or aimed at chosen people with a release condition on the person property `email`; `demo` (true
for the shared demo account) can be matched too. A change reaches the server within a minute, with no redeploy.

The server polls PostHog for the rules every minute (`POSTHOG_KEY`, `POSTHOG_SECRET_KEY`, `POSTHOG_HOST`) and
decides each answer itself ("local evaluation"). With `strictLocalEvaluation`, it never asks PostHog about an
account, and it sends no events, so account ids and emails stay on this server. A flag whose rules only PostHog's
servers can decide (experience continuity, static cohorts, early-access features) stays at its default; so does
every flag while PostHog can't be reached, or if its quota runs out. Signed out, every flag is at its default.

Without both PostHog keys (local development, tests), `ORORA_FLAGS` switches flags on or off for everyone, e.g.
`ORORA_FLAGS=ask-orora=on`; a flag it doesn't name keeps its default. `/api/health` shows which is in use.

| Flag | Default | Gates |
| --- | --- | --- |
| `live-bank` | off | Where the account's bank data comes from: off, the simulated bank in the page; on, the live bank through `/api/bank/*` (`bank.server.ts`, which refuses accounts without it). The demo account is always simulated. |
| `ask-orora` | off | ORORA's AI: the Ask page and "Ask" in the navigation, "Ask about this" on the overview's notes, ORORA's read, and sorting statements with AI (`/api/chat` and `/api/ai/*` refuse with 403). The customer's own AI mode switch sits on top: the flag says whether an account may have it, the switch whether they want it. |

To add a flag, add it to `src/lib/flags.ts` and create a flag with the same key in PostHog. Code asks OpenFeature,
not PostHog, so another OpenFeature provider can replace PostHog's in `configureFlags` without other changes.

## Analytics

With `POSTHOG_KEY` set (and `ORORA_ANALYTICS` not `off`), every page asks once, in a small banner, whether ORORA
may count which features get used; Profile → Preferences changes the answer. It's kept per browser. Until a
visitor says yes, PostHog isn't downloaded, nothing is stored for it and nothing is sent.

With a yes (`src/lib/analytics.ts`), the browser sends:

- the named events in `src/lib/analytics-privacy.ts` and the few properties each may carry: sign-up, sign-in,
  the welcome's recovery code kept and how the person chose to start (a bank, a statement or nothing yet), bank
  linked, statement imported, transaction added, recategorised or deleted, budget or goal saved, chart lines
  changed, data exported, Ask ORORA opened and asked, a statement sorted with AI, and the AI switches turned on
  or off. Never amounts, balances, merchants, categories, counts, names, emails or anything typed;
- page views when the path changes, with every address cut at the path (the transaction search is in `?q=`);
- the account id once someone signs in (never their name or email). The shared demo account stays anonymous,
  tagged `demo`.

Autocapture, session recording, heatmaps, surveys, web vitals, error tracking, browser feature flags and
PostHog's remote config are switched off in code, so no setting in PostHog's dashboard can switch them on, and
nothing is loaded from PostHog: its slim build is bundled and downloaded only after a yes (about 55 kB gzipped;
error tracking would need all of PostHog's extensions, about 70 kB more). It keeps its ids in localStorage, not
cookies. PostHog's "Discard client IP data" project setting drops visitors'
IP addresses too.

## Sign-in, step by step

Keys are derived in the browser (`src/lib/crypto/keys.ts`): PBKDF2-SHA256, 600 000 rounds, a random 16-byte
salt per account, then HKDF splits the result into an **auth key** and a **wrap key**.

- **Register:** the browser makes a random 256-bit data key and a recovery code, wraps the data key under the
  password's wrap key and the code's wrap key, and sends the auth keys and wrapped copies. The code is shown once.
- **Sign in:** `prelogin` returns the account's salt (made-up but stable for unknown emails, so it doesn't reveal
  which emails exist); the browser sends the auth key; the server answers with the password-wrapped data key and
  a session cookie. The browser unwraps the data key and keeps it in memory.
- **Reloads:** each session has a random device key. The browser keeps the data key wrapped by it in
  localStorage; `GET /me` hands the device key back to the session cookie. Signing out or the session ending
  deletes the server's half, so the device's copy is useless.
- **Forgot password:** the recovery code proves itself and unlocks its wrapped copy; the browser re-wraps the same
  data key under the new password and a new recovery code. Every device is signed out; the data survives.
- **Change password:** the same, proven with the current password; other devices are signed out.

The cookie is `HttpOnly; SameSite=Strict` (scripts can't read it, other sites can't send it), and over HTTPS it's
`__Host-orora_session` with `Secure`. Auth responses are `Cache-Control: no-store`.

- **Timeouts:** the cookie has no `Max-Age`, so closing the browser ends it. A session ends after 17 minutes
  without a request and 12 hours after sign-in, however busy. The browser signs out first, after 15 minutes
  without activity in any tab (`SessionTimeout.tsx`, with a minute's "Still there?"), and while someone reads
  without asking the server for anything it calls `POST /api/auth/activity` at most once a minute.

The demo account (`demo@orora.test` / `orora-demo-1`, unless `ORORA_DEMO_ACCOUNT=false`) is public, so its data
key is too: it has no backup, so each device's demo data stays on that device (otherwise every visitor would see,
and could change, every other visitor's budgets). It can't be renamed, re-passworded or closed.

## Setting up a new account

A new account goes through a short welcome once (`src/components/onboarding/WelcomePage.tsx`, steps chosen by
`src/lib/onboarding.ts`). Its progress is account metadata on the `users` row, never anything about money, and
`publicUser` reports it as `user.setup = { recoverySaved, started }` (both always true for the demo account):

| Column | Set | Cleared |
| --- | --- | --- |
| `recovery_saved_at` | `POST setup { step: 'recovery-saved', recoveryAuthKey }`: the key stretched from the code on screen must match the account's current recovery hash. A mismatch (a code replaced since, on another device) is `409 recovery_replaced`, and isn't counted as a failed guess. | `recovery/rotate` and `recovery/finish`: a new code has to be confirmed again. `rotate` answers `{ user }`. |
| `started_at` | `POST setup { step: 'started' }`, refused with `409 recovery_unsaved` until the code is confirmed. Kept once set. | Never. |

- **Existing accounts** got both columns set to `created_at` when the columns were added (both stores, one
  transaction; Postgres holds a table lock so two instances can't both backfill), so nobody who signed up
  earlier is sent through the welcome. `store.postgres.test.ts` checks this against a real Postgres when
  `ORORA_TEST_DATABASE_URL` is set (it works in throwaway schemas of its own); `npm test` skips it otherwise.
  Never point it at the live database. A throwaway local one:

  ```sh
  initdb -D /tmp/orora-pg -U orora --auth=trust
  pg_ctl -D /tmp/orora-pg -o "-p 55432 -k ''" -l /tmp/orora-pg.log start
  ORORA_TEST_DATABASE_URL=postgres://orora@127.0.0.1:55432/postgres npm test
  ```
- **Which way the person started** (a bank, a statement or nothing yet) never reaches this server. With analytics
  consent, PostHog hears that choice and nothing more (`onboarding_started`), and that the code was kept
  (`onboarding_recovery_saved`).
- **The dashboard guard** (`src/routes/dashboard.tsx`) sends an account that hasn't started to
  `/dashboard/welcome?next=…`, and anyone who has started away from it.
- **The code is shown from memory only.** A refresh, a closed tab, another device or signing in again has no code
  to show, so the welcome first asks for the code they kept (checked with `setup` → `recovery-saved`), and only
  if they don't have it asks for the password and makes a fresh one (`recovery/rotate`). Nothing replaces a code
  by itself, so someone who wrote it down but never got the confirm through keeps the code they have.

## Signing out other devices

"Sign out others", a password change, a reset with the recovery code and closing the account end other devices'
sessions **at once**, not at their next reload. Every guarded request already re-checks the database, so an ended
session can't do anything new; what this adds is that an open device lets go of what it already has (the unlocked
key and the decrypted dashboard) within about a second.

- Each signed-in browser holds one `GET /api/auth/events` stream (server-sent events). One tab per browser holds
  it (Web Locks; tabs share the cookie), so local HTTP/1.1 dev never runs out of connections. The wire format:
  `event: ready` at once, a `: ping` comment every 25 s (Cloudflare drops idle connections at about 100 s), then
  `event: ended` with `{"reason": …}` and the server closes it. It also closes without a reason after 30 minutes,
  on shutdown, or when the browser goes away; the browser reconnects with growing, jittered waits.
- The handlers that delete sessions announce exactly the token hashes they deleted (`deleteSessions` and
  `deleteUser` return them, `RETURNING` in both databases), with a reason: `signed_out_elsewhere` (revoke-others),
  `password_changed`, `password_reset` (recovery/finish, before the new session starts), `account_closed` (every
  session but the closing one's) and `signed_out` (logout, so the tab holding the stream follows; `inactive` when
  the browser signs out for want of activity). A stream whose session lapsed says `inactive` before the 12-hour
  limit and `expired` after it. Tabs in the
  browser that asked share its session, so they stay signed in.
- The reason is remembered in memory for a day, so a device that was asleep, offline or closed gets it on its next
  request: every 401 from `/api/auth/*`, `/api/backup` and `/api/ai/*` carries `error.reason` (`admit` in
  `ai.server.ts` looks it up for the AI routes). When the server doesn't know why (the session expired, or ended
  before a restart), the 401 has no reason, and the browser asks `/api/auth/session` once before signing out. The
  chat answers in its own shape and says in the conversation that the session has ended.
- A stream re-checks its row every 2 minutes too, so an ending nobody announced (expiry) still reaches it.
- The demo account can never be signed out from elsewhere, so `GET /api/auth/events` answers it 204 (no stream).
  `GET /api/auth/session` is a cheap "still signed in?" for a page coming back into view.

In the browser (`src/lib/session-watch.ts`, `src/lib/auth-client.ts`), one `endSession(reason)` stops every request
in flight, zero-fills and drops the data key, removes the device copy, clears each module's caches
(`src/lib/session-reset.ts`), clears the device's synced records (all of them when the account was closed), tells
the other tabs, and leaves for the sign-in page, which says why in one calm line. Any 401 `unauthorized` while
signed in takes the same path, so a stream that doesn't get through can't leave a device working; if a proxy
buffers the stream, the page checks once a minute instead, and on every return to the page.

## Secrets and rotation

- `ORORA_VAULT_SECRET` is required in production: at least 32 characters, not the `.env.example` placeholder.
  `pnpm dev` falls back to a development secret when it's unset. Generate one with `openssl rand -base64 48`.
- **Never change it in place**: every stored hash would stop matching, so nobody could sign in. To rotate, move
  the current value into `ORORA_VAULT_PREVIOUS_SECRETS` (comma-separated) and set a new one; hashes are re-made
  with the new secret at each person's next sign-in. Remove a previous secret once everyone has signed in since.

## What this doesn't protect against

- Code running inside the page (a cross-site scripting bug, or a malicious browser extension) can read whatever is
  decrypted while it's open. The CSP and React's escaping make injection hard; nothing can make it harmless.
- Someone with this device's files **and** a session that hasn't ended can unlock it, like any signed-in web app.
- With Postgres, rate limits are shared by every instance and survive restarts (`docs/adr/0002-shared-rate-limits.md`).
  With SQLite they live in this process's memory, which is right for its one server. Per-address limits read the
  proxy's `CF-Connecting-IP` /
  `X-Forwarded-For` only on Render or with `ORORA_TRUST_PROXY=true`; elsewhere they use the connection's address.
  Each account's backup is capped at 8 MB, and each address may save 64 MB of backups a day.
- Each instance holds only its own streams. With Postgres, an ending announced on one instance reaches devices
  connected to the others over `LISTEN/NOTIFY` within milliseconds; an instance that isn't listening at that
  moment (restarting, reconnecting) misses it, and its devices hear at their stream's next database check (within
  2 minutes) or their next request. The reasons are kept in each instance's memory, so a restart forgets them and
  a device that was away then hears only that its session ended.
- Emails aren't verified (nothing is ever sent), and registering an email that's taken says so.
- The backup can't be read or altered unnoticed, but the server could hand a device an older copy of a setting
  than the latest (it can't be told apart from one the customer saved earlier), or withhold it. It also sees
  when each setting changes and roughly how big it is: records are compressed, then padded to one of a few
  sizes before they're sealed, so the exact size doesn't show (`docs/adr/0001-pad-sealed-records.md`).
- Ask ORORA spends money on the operator's Anthropic key. The limits above bound it (with SQLite they reset when
  the server restarts); set a monthly spend limit in the Anthropic Console as the real ceiling. Anyone with an
  account (or the shared demo account) can use it, so a determined visitor can use up the day's allowance.
