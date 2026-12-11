# ORORA's MCP server

Lets an AI agent (Claude Desktop, Claude Code, or any app that speaks MCP) read an ORORA account: spending,
budgets and goals, recurring payments, transactions, accounts, what's safe to spend and debt payoff. It runs
on your computer and decrypts there. ORORA's server still never sees your data, and the agent can't change
anything. The reasons are in [ADR 8](../../docs/adr/0008-local-mcp-server.md).

## Set up

You need Node 26 and this repository, with `pnpm install` run once.

1. **Sign in** in a terminal. The password is typed hidden and never stored:

   ```sh
   pnpm mcp:sign-in                          # https://orora-g2f9.onrender.com
   pnpm mcp:sign-in http://localhost:3000    # or a local server
   ```

2. **Add the server to your agent**, using the full path to this repository:

   - Claude Code:

     ```sh
     claude mcp add orora -- node --disable-warning=ExperimentalWarning \
       --import /path/to/orora/scripts/source-loader.mjs /path/to/orora/src/mcp/main.ts
     ```

   - Claude Desktop, in `claude_desktop_config.json`:

     ```json
     {
       "mcpServers": {
         "orora": {
           "command": "node",
           "args": [
             "--disable-warning=ExperimentalWarning",
             "--import", "/path/to/orora/scripts/source-loader.mjs",
             "/path/to/orora/src/mcp/main.ts"
           ]
         }
       }
     }
     ```

3. **Ask**, for example: "What did I spend on eating out this month, compared with last month?"

4. **Sign out** when you're done. This ends the session on ORORA's server, so the saved key can't be opened
   again:

   ```sh
   pnpm mcp:sign-out
   ```

The session follows a browser tab's rules: it ends after 17 unused minutes, or 12 hours at most. After that,
the tools say to sign in again. The server picks up the new session without a restart.

## Tools

All of them only read. Each has the same description and answer as in Ask ORORA (`src/lib/ai/tools.ts` and
`answers.ts`).

| Tool | Answers |
| --- | --- |
| `get_spending_summary` | Totals, categories, top merchants and notes for a period, compared with the one before |
| `get_budgets_and_goals` | Budgets with their pace, goals with their progress, suggested limits |
| `get_recurring_payments` | Subscriptions and debit orders, the next due, price changes |
| `find_transactions` | Search by words, category, dates and direction over 12 months |
| `get_accounts` | Accounts (last four digits only) and uploaded statements |
| `get_safe_to_spend` | Safe to spend until payday, and whether a purchase fits |
| `plan_debt_payoff` | Interest, payoff dates and the payment that clears a debt by a date |

If AI mode is off for the account (Profile → AI mode), every tool refuses.

## Files

| File | What it does |
| --- | --- |
| `session.ts` | Sign-in, the saved session (`~/.config/orora/mcp-session.json`, mode 0600) and sign-out |
| `account-data.ts` | Loads the bank's transactions and the backup, opens it and builds the dashboard |
| `account-source.ts` | Shares one load a minute between answers, and opens the session again after it ends |
| `read-tools.ts` | The tools |
| `server.ts`, `main.ts` | The MCP server, and starting it over stdio |
| `sign-in.ts`, `sign-out.ts` | The two terminal commands |
