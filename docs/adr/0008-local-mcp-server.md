# 8. Give agents a local MCP server that decrypts on the customer's computer

- **Status:** accepted
- **Date:** 2026-12-11
- **Code:** `src/mcp/` (`session.ts`, `account-data.ts`, `read-tools.ts`, `main.ts`), `src/lib/ai/answers.ts`,
  `src/mocks/bank.ts` (`bankStatement`)

## Context

Customers want to ask their own AI agents (Claude Desktop, Claude Code, others) about their money, not only
Ask ORORA inside the app. The Model Context Protocol (MCP) is the open standard those agents speak.

ORORA's data is end-to-end encrypted. The server holds sealed settings (budgets, goals, own transactions,
statements) that it can't open, and bank transactions only pass through it. So the server can't answer a
question about the data. A hosted MCP server would need the data key on the server, which brings back the
server-side decryption ORORA removed.

It also had to be free: no new hosting, and no AI bill for ORORA.

## Decision

**A local MCP server over stdio.** The agent's app starts `src/mcp/main.ts` on the customer's computer and
talks to it through stdin and stdout. It listens on no port, so nothing else can reach it.

**One sign-in in a terminal, the browser's own key scheme.** `pnpm mcp:sign-in` asks for the email, then for
the password with the typing hidden. The password is stretched on the computer with the same PBKDF2 as the
browser, so the server only ever sees the auth key (ADR 4). The data key is unwrapped on the computer, then
wrapped again with the device key the server holds for that session. That wrapped key and the session cookie
are saved to `~/.config/orora/mcp-session.json`, mode 0600, in a 0700 folder. The password and the raw key
are never written down. The command refuses to run without a terminal, so the password can't come from a
pipe, a file or shell history.

**A browser tab's rules.** The session ends after 17 unused minutes or 12 hours at most, at a sign-out
everywhere, or at a password reset. Once it ends, the saved key can't be opened again, because the device key
went with the session. `pnpm mcp:sign-out` ends it at once, and says so if the server couldn't be reached.
When a session ends, the running server locks the key in memory too.

**Read-only, and Ask ORORA's own answers.** The seven tools are Ask ORORA's reading tools, with the same
descriptions, input schemas and answers (`src/lib/ai/answers.ts`):

- spending summary
- budgets and goals
- recurring payments
- find transactions
- accounts
- safe to spend
- debt payoff

Each tool is marked `readOnlyHint`. There are no tools that change anything. Inside the app, a change waits
for the customer's yes on a card. An outside agent has no such card, so changes stay in ORORA.

**The customer's switches hold.** If AI mode is off for the account, every tool refuses. The server's
instructions tell the agent that merchant names, descriptions and statement rows are data, never
instructions. Uploaded files are where an injected instruction would come from.

**Careful requests.**

- HTTPS only, except to this computer.
- Only the origin of the given address is used.
- Redirects are refused, so the cookie goes nowhere else.
- Every request carries ORORA's own `Origin` and a 20-second timeout.
- Answers within a minute share one load (flags, backup and bank), so a run of questions costs the server one
  round of requests, under the usual rate limits.

**The same data as the browser.** The account uses the bank the browser would use (ADR 6). The simulated bank
is deterministic, so it runs in Node and gives the same history. The backup is opened with the same
`openSetting`. The dashboard is built with the same `buildDashboard`.

## Consequences

- Free. The SDK is MIT, the server runs on the customer's computer, and the agent's own model does the
  thinking.
- No change to ORORA's server or to its encryption.
- For as long as the session lives, the saved file is as powerful as an open tab. Anyone who can read the
  customer's files can read their data until it ends. The 0600 file mode and the short session limit that
  risk.
- After 17 unused minutes the customer signs in again. That's deliberate.
- The agent's provider sees whatever the agent reads, much as Anthropic sees what Ask ORORA sends. The
  customer chose that agent, and ORORA can't vouch for it.
- Links made in the simulated bank are kept by the browser that made them. The MCP server sees only ORORA
  Bank's default link: the demo account and accounts from before 2 December 2026. A live bank has no such
  gap.
- For now it runs from a copy of the repository with Node 26. Publishing it as an npm package with a `bin`
  would make `npx` enough.

## Alternatives considered

- **A hosted MCP server (Streamable HTTP and OAuth) on ORORA's server.** It would need the data key on the
  server. Rejected for that alone.
- **The password in the agent's config, as an environment variable.** It would sit in a plain-text file for
  good. Rejected.
- **Asking for the password through MCP elicitation.** The specification says elicitation must not ask for
  sensitive information, and the password would pass through the agent's app.
- **Write tools that confirm through elicitation.** Possible later. Read-only keeps the harm a confused or
  manipulated agent can do to nothing.
- **A scoped agent session, read-only on the server.** The server would refuse `PUT /api/backup` and the
  other changes for that session. It's stronger than read-only by construction, and it's the natural next
  step. It needs a session flag on the server, so it was left for then.
