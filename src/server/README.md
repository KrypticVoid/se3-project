Server-only boundary. Secret, database and crypto code lives in `*.server.ts`; the
`@tanstack/react-start/server-only` import makes accidental client imports fail at build time.

## What the server knows

The server holds **accounts and sessions only**. Customer data (bank transactions, budgets, goals, added
transactions, statements) never reaches it: it stays on each device, encrypted in the browser with a key the
server can't open (`src/lib/crypto`, `src/lib/spending/client.ts`).

| The server stores | It never sees |
| --- | --- |
| Name, email, when the account was made | The password or the recovery code |
| A peppered scrypt hash of the **auth key** (derived from the password in the browser) | The **wrap key** (the other half of that derivation) |
| The data key **wrapped by the password**, and **wrapped by the recovery code** | The data key itself, or any customer data |
| Sessions: SHA-256 of the cookie token, and a per-session **device key** | |

A copy of the database therefore can't sign anyone in (hashes, peppered with a secret that isn't in it) and
can't read anyone's data (there is none; the wrapped keys need the password).

## Files

| File | Role |
| --- | --- |
| `auth-api.server.ts` | `/api/auth/*` (served by `src/routes/api/auth/$.ts`): prelogin, register, login, logout, me (GET/PATCH/DELETE), password, sessions, sessions/revoke-others, recovery/start, recovery/finish, recovery/rotate. Creates the demo account on first use. |
| `auth.server.ts` | Hashing auth keys (scrypt N=2^12 over an HMAC with the server secret; older N=2^14 hashes are re-made at sign-in), sessions (30 days, sliding), and the session cookie. |
| `store.server.ts` | Accounts database: Postgres when `DATABASE_URL` is set, otherwise SQLite (`node:sqlite`) at `ORORA_DATA_DIR/accounts.db` (default `.data/`). Same SQL, one interface. |
| `rate-limit.server.ts` | In-memory limits: 10 wrong passwords or recovery codes per account per 15 minutes (from any address), 40 sign-in attempts and 300 auth requests per address, 5 new accounts per address an hour. |
| `keep-awake.server.ts` | On Render, visits the site's own public `/api/health` every 10 minutes so the free plan never puts it to sleep (about 730 of the 750 free hours a month). Started by the first request; `ORORA_KEEP_AWAKE=false` turns it off. |
| `secret.server.ts` | `ORORA_VAULT_SECRET` (and previous secrets for rotation), the pepper for stored hashes. |
| `../start.ts` | Request middleware: security headers, a per-request CSP nonce (production builds), and CSRF checks for server functions and every `/api/` request that changes something (403 when `Sec-Fetch-Site` isn't same-origin, or, without it, when the `Origin`/`Referer` is another site). |
| `../routes/api/health.ts` | `GET /api/health`: 200 when the secret is usable and the accounts database answers; 503 with the reason (never a secret) otherwise. |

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
key is too: each device's demo data still stays on that device. It can't be renamed, re-passworded or closed.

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
