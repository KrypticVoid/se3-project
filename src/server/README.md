Server-only boundary. Secret, database and crypto code lives in `*.server.ts`; the
`@tanstack/react-start/server-only` import makes accidental client imports fail at build time.

## What the server knows

The server holds **accounts, sessions and each account's sealed backup**. Customer data never reaches it in a
form it can read: everything is encrypted in the browser with a data key the server never has
(`src/lib/crypto`, `src/lib/spending/client.ts`).

- **Bank transactions** stay on each device. The bank is their source, so every device fetches them again.
- **The customer's own settings** (budgets, goals, category changes, transactions added by hand or imported,
  statements) are also kept in the account's **backup** (`backup-api.server.ts`), so they follow the customer to
  any device and survive a cleared browser. The backup holds the same AES-256-GCM envelopes the device does,
  each bound to its account and setting.

| The server stores | It never sees |
| --- | --- |
| Name, email, when the account was made | The password or the recovery code |
| A peppered scrypt hash of the **auth key** (derived from the password in the browser) | The **wrap key** (the other half of that derivation) |
| The data key **wrapped by the password**, and **wrapped by the recovery code** | The data key itself |
| Sessions: SHA-256 of the cookie token, and a per-session **device key** | |
| The backup: one sealed envelope per setting, its version and when it changed | What's in it (it learns only sizes, and when things change) |

A copy of the database therefore can't sign anyone in (hashes, peppered with a secret that isn't in it) and
can't read anyone's data (the backup is ciphertext, and the wrapped keys need the password or recovery code).

**ORORA's AI is the one exception, and only when the customer uses it.** Three features send summaries
through this server to Anthropic's Claude; none of them stores anything here or logs content:

- **Ask ORORA** (`chat.server.ts`), the Ask page. The model gets tool definitions only
  (`src/lib/ai/tools.ts`); when it calls one, the browser answers from the data it has decrypted
  (`src/components/ai/chat-tools.ts`), and that one short answer (totals, a category list, a few matching
  transactions) goes to Anthropic. The conversation lives in the page's memory and ends on reload. The page
  says so under the composer.
- **ORORA's read** (`ai-tasks.server.ts`, `/api/ai/read`), on the overview, only after the customer says yes
  to it (saved on the device, `src/lib/preferences.ts`): the period's summary (totals, categories, top
  merchants, budgets, goals, recurring payments) for a written headline and notes. The browser keeps each
  read in memory, so the same data isn't read twice in a visit.
- **Sorting statements** (`ai-tasks.server.ts`, `/api/ai/classify`), when the customer presses "Sort with
  AI" or has chosen to always: one line per merchant ORORA hasn't seen before (the bank's text with runs of
  four or more digits hidden, and the amount), plus up to 40 of their own merchant-to-category choices as
  examples. Nothing is saved until they import the reviewed statement.

## Files

| File | Role |
| --- | --- |
| `auth-api.server.ts` | `/api/auth/*` (served by `src/routes/api/auth/$.ts`): prelogin, register, login, logout, me (GET/PATCH/DELETE), password, sessions, sessions/revoke-others, recovery/start, recovery/finish, recovery/rotate. Creates the demo account on first use. |
| `auth.server.ts` | Hashing auth keys (scrypt N=2^12 over an HMAC with the server secret; older N=2^14 hashes are re-made at sign-in), sessions (30 days, sliding), and the session cookie. |
| `backup-api.server.ts` | `/api/backup` (served by `src/routes/api/backup.ts`). GET returns each setting's version and the sealed copies that differ from the device's (`?have=budgets.3,…`); PUT saves one or more settings, all or none, each from the version it was made from, and answers 409 with the current copies when another device saved first (the browser makes its change again on top: `src/lib/spending/backup.ts`). Needs a session; 600 requests an hour per account; envelopes are validated and capped at about 1.5 MB each. None for the demo account. |
| `store.server.ts` | Accounts database: Postgres when `DATABASE_URL` is set, otherwise SQLite (`node:sqlite`) at `ORORA_DATA_DIR/accounts.db` (default `.data/`). Same SQL, one interface. |
| `rate-limit.server.ts` | In-memory limits: 10 wrong passwords or recovery codes per account per 15 minutes (from any address), 40 sign-in attempts and 300 auth requests per address, 5 new accounts per address an hour. |
| `keep-awake.server.ts` | On Render, visits the site's own public `/api/health` every 10 minutes so the free plan never puts it to sleep (about 730 of the 750 free hours a month). Started by the first request; `ORORA_KEEP_AWAKE=false` turns it off. |
| `ai.server.ts` | What every AI request shares, with [TanStack AI](https://tanstack.com/ai) and its Anthropic adapter: a session, the `ask-orora` flag on for that account (403 otherwise) and `ANTHROPIC_API_KEY` (503 without); the model is `ORORA_AI_MODEL` (default `claude-opus-5-5`, low effort, Anthropic's refusal fallbacks on). Limits a day, counted per request to the model across all three features: 80 per account, 120 per address, and `ORORA_AI_DAILY_LIMIT` (600) for the whole server. |
| `chat.server.ts` | `/api/chat` (served by `src/routes/api/chat.ts`), Ask ORORA. GET says whether a model is set up; POST runs one turn (at most 4 096 output tokens) and streams it as server-sent events. Conversations over 60 messages or 200 kB are turned away. Provider errors are logged here and reach the browser as a plain "failed". |
| `ai-tasks.server.ts` | `POST /api/ai/read` and `POST /api/ai/classify` (served by `src/routes/api/ai/`): one model call each, answered in a fixed JSON shape (`src/lib/ai/read.ts`, `src/lib/ai/sorting.ts`) and trimmed before it's returned. Bodies are validated before anything is counted or sent: the read takes at most 48 kB, sorting at most 120 merchants. A failed call is a 502 with no provider details. |
| `chat-fake.server.ts` | `pnpm dev` with `ORORA_AI_FAKE=true`: a scripted stand-in for Claude that uses the same tools and answer shapes, so the chat, the read and statement sorting can be tried and tested without a key. Ignored in production. |
| `secret.server.ts` | `ORORA_VAULT_SECRET` (and previous secrets for rotation), the pepper for stored hashes. |
| `../start.ts` | Request middleware: security headers, a per-request CSP nonce (production builds), and CSRF checks for server functions and every `/api/` request that changes something (403 when `Sec-Fetch-Site` isn't same-origin, or, without it, when the `Origin`/`Referer` is another site). |
| `../routes/api/health.ts` | `GET /api/health`: 200 when the secret is usable and the accounts database answers; 503 with the reason (never a secret) otherwise. Also reports `ai: ready` or `off` (never which key), `analytics: on` or `off`, and where feature flags come from: `{source: posthog, ready}` (ready is false until PostHog's rules arrive, e.g. with a wrong key) or `{source: environment, flags}`. |
| `flags.server.ts` | Feature flags with [OpenFeature](https://openfeature.dev) and PostHog's provider, or `ORORA_FLAGS` without PostHog (see below). `GET /api/flags` (served by `src/routes/api/flags.ts`) gives the browser its account's answers; `flagOn` checks one on the server. |
| `analytics.server.ts` | `GET /api/analytics` (served by `src/routes/api/analytics.ts`): where the browser sends analytics (PostHog's public project key and host), or `null` when it's off. Also adds that host to the CSP's `connect-src`. See "Analytics" below. |

## Feature flags

Features can be switched on and off without a code change, for everyone or for some accounts. The flags and
their defaults are in `src/lib/flags.ts`; the server decides with OpenFeature (`flags.server.ts`) and enforces
the answer, and the browser asks `/api/flags` what to show (`src/hooks/useFlags.tsx`).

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
| `ask-orora` | off | ORORA's AI: the Ask page and "Ask" in the navigation, "Ask about this" on the overview's notes, ORORA's read, and sorting statements with AI (`/api/chat` and `/api/ai/*` refuse with 403) |

To add a flag, add it to `src/lib/flags.ts` and create a flag with the same key in PostHog. Code asks OpenFeature,
not PostHog, so another OpenFeature provider can replace PostHog's in `configureFlags` without other changes.

## Analytics

With `POSTHOG_KEY` set (and `ORORA_ANALYTICS` not `off`), every page asks once, in a small banner, whether ORORA
may count which features get used; Profile → Preferences changes the answer. It's kept per browser. Until a
visitor says yes, PostHog isn't downloaded, nothing is stored for it and nothing is sent.

With a yes (`src/lib/analytics.ts`), the browser sends:

- the named events in `src/lib/analytics-privacy.ts` and the few properties each may carry: sign-up, sign-in,
  bank linked, statement imported, transaction added, recategorised or deleted, budget or goal saved, data
  exported, Ask ORORA opened and asked. Never amounts, balances, merchants, categories, counts, names, emails or
  anything typed;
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

The demo account (`demo@orora.test` / `orora-demo-1`, unless `ORORA_DEMO_ACCOUNT=false`) is public, so its data
key is too: it has no backup, so each device's demo data stays on that device (otherwise every visitor would see,
and could change, every other visitor's budgets). It can't be renamed, re-passworded or closed.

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
- Rate limits live in this process's memory: right for one server (the free plan), but several servers would
  need shared limits (Redis, or the proxy). Per-address limits trust the proxy's `CF-Connecting-IP` /
  `X-Forwarded-For`.
- Emails aren't verified (nothing is ever sent), and registering an email that's taken says so.
- The backup can't be read or altered unnoticed, but the server could hand a device an older copy of a setting
  than the latest (it can't be told apart from one the customer saved earlier), or withhold it. It also sees how
  big each setting is and when it changes.
- Ask ORORA spends money on the operator's Anthropic key. The limits above bound it, but they reset when the
  server restarts; set a monthly spend limit in the Anthropic Console as the real ceiling. Anyone with an
  account (or the shared demo account) can use it, so a determined visitor can use up the day's allowance.
