# ORORA

**Spending insights that stay private.** ORORA turns account activity into plain answers: where the money
went, what changed, which subscriptions crept up, and whether you're on track this month. Everything about
your money is encrypted in your browser with a key only your password (or recovery code) can unlock, so the
server can't read it.

Built with TanStack Start, React 19 and TypeScript, served by Nitro on Node 26, with Postgres or SQLite for
accounts.

- **Overview:** what you spent and how it compares, a running chart against last month, categories, merchants,
  recurring payments, and a few notes worth knowing (a price rise, a cancelled subscription, a category
  creeping up, what's safe to spend until payday once the debit orders have gone off).
- **Budgets and goals** with month-end forecasts, suggestions from your own history, and goals that track their
  own pace. A debt can carry its interest rate, to show what it costs a month and what paying a little more
  saves.
- **Bring your data in:** connect a bank (simulated open-banking consent), import a CSV, OFX or PDF statement
  (you check every row first), or add transactions by hand. A first bank link starts with the bank's identity
  check (FICA, simulated): an SA ID number or passport checked as it's typed, an address, and four one-tap
  declarations. Without a bank, an account still works from what you add and upload. The bank is simulated in
  the page; a feature flag (`live-bank`) sends an account to a real bank API instead, with no new build
  (ADR 0006).
- **Ask ORORA** (optional, behind a feature flag): ask Claude about your own money from a small panel over any
  page, or ask it to do something (set a budget, track a debt, re-sort purchases). Every change waits for your
  yes on screen and can be undone. Only the figures it asks for leave the device.
- **Your own AI agent:** a local MCP server lets Claude Desktop, Claude Code or any MCP client read your
  spending, budgets and goals. It decrypts on your computer and can't change anything (ADR 0008,
  [`src/mcp/README.md`](src/mcp/README.md)).
- **Your data follows you:** an end-to-end encrypted backup syncs settings between devices. Signing out
  another device takes effect there within a second, and a session ends after 15 minutes without activity
  (with a minute's warning) or 12 hours after sign-in.
- **Phone first:** one scrolling column with bottom sheets on phones, keyboard and screen-reader support
  everywhere, and light and dark themes.

## Contents

- [Quick start](#quick-start)
- [How it fits together](#how-it-fits-together)
- [Scripts](#scripts)
- [Testing](#testing)
- [Running in production](#running-in-production)
- [Configuration](#configuration)
- [Project layout](#project-layout)
- [Further reading](#further-reading)
- [References and studies](#references-and-studies)

## Quick start

You need **Node 26** (see `.nvmrc`; `pnpm install` refuses any other major) and **pnpm 10.33.2** (pinned in
`package.json`).

```sh
nvm use                                  # or fnm use: both read .nvmrc
npm install --global pnpm@10.33.2        # Node 25+ no longer ships corepack
pnpm ci
pnpm dev                                 # http://localhost:3000
```

Then choose **Use demo account** on the sign-in form (`demo@orora.test` / `orora-demo-1`). Its bank history is
generated: South African merchants, debit orders, payday on the 25th, and a few stories for the notes to find.
You can also create your own account. Sign-up asks whether to connect your bank now: yes leads to the bank's
identity check and then to choosing a bank; not now starts you off adding spending or uploading statements,
with connecting a bank always a tap away. Either way, the welcome first has you keep your recovery code.

`pnpm dev` needs no `.env`. It uses a development server secret, keeps accounts in SQLite under `.data/`,
and leaves AI and analytics off. To try Ask ORORA without an API key, copy `.env.example` to `.env` and set:

```sh
ORORA_FLAGS=ask-orora=on
ORORA_AI_FAKE=true          # a scripted stand-in for Claude, `pnpm dev` only
```

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI] --> Vault[(Encrypted vault<br/>IndexedDB)]
    UI --> Bank[Simulated bank and<br/>identity check, in the page]
    Keys[PBKDF2 + HKDF<br/>auth key / wrap key] --> UI
  end
  subgraph Computer["Your computer (optional)"]
    Agent[AI agent<br/>Claude Desktop, Claude Code]
    Agent -- MCP over stdio --> MCP[ORORA MCP server<br/>decrypts here, read-only]
  end
  subgraph Server["Server (Nitro, Node 26)"]
    Auth[Auth API<br/>sessions, scrypt,<br/>sign-out stream]
    Backup[Backup API<br/>sealed envelopes]
    AI[AI proxy]
    Flags[Feature flags<br/>evaluated here]
    Limits[Rate limits]
    LiveBank[Live bank proxy<br/>live-bank flag]
  end
  UI -- auth key, wrapped keys --> Auth
  UI -- AES-GCM envelopes --> Backup
  UI -- figures it asks for --> AI --> Claude[(Anthropic)]
  UI -. flag on .-> LiveBank --> BankAPI[(Bank API)]
  UI -- which are on --> Flags
  UI -. events, with consent .-> PostHog[(PostHog)]
  MCP -- its own session --> Auth
  MCP -- sealed envelopes --> Backup
  Auth & Backup & Limits --> DB[(Postgres or SQLite)]
  Flags -- flag definitions --> PostHog
```

- **Encryption happens in the browser.** The password is stretched with PBKDF2 (600 000 rounds) and split with
  HKDF into an **auth key** (sent to prove the password) and a **wrap key** (never leaves the browser, and
  unwraps the data key). Every record is compressed, padded and sealed with AES-256-GCM, bound to its owner
  and slot. The server stores only ciphertext and a peppered scrypt hash of the auth key.
  `src/server/README.md` has the full threat model and a table of what the server stores and never sees.
- **Server and client stay apart.** Secrets, database and crypto code live in `*.server.ts` files guarded by
  `server-only`, so importing one into the client fails the build. Pure logic (money, dates, insights, crypto)
  lives in plain `.ts` modules that run anywhere and are unit-tested.
- **Scales past one instance.** With Postgres, rate limits are shared between instances and survive deploys
  (ADR 0002), and "you were signed out" reaches devices on every instance at once (ADR 0003).
- **Agents read on your computer, not the server.** The MCP server signs in like a browser (password typed
  in a terminal, never stored), holds its own session that ends like a tab's, and opens the sealed backup
  locally. Bank and transaction text reaches the agent as data, never as instructions (ADR 0008).
- **Small downloads.** Scripts, styles and SVGs are Brotli-compressed at build time, the fonts are trimmed to
  the weights the app uses, and dialog flows load when they open: a first visit fell from 438 KB to 341 KB
  (ADR 0009, `pnpm measure:transfer`).
- **Money is integer cents**, with explicit rounding rules (`src/lib/money.ts`).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development server with hot reload on port 3000 |
| `pnpm build` | Production build into `.output/` (client assets and a self-contained Node server) |
| `pnpm start` | Runs the production build (reads `.env` if present) |
| `pnpm check` | Typecheck, lint, unit tests and component tests: what CI runs before the build |
| `pnpm typecheck` | Compiles the messages, then `tsc --noEmit` (strict, `noUncheckedIndexedAccess`) |
| `pnpm i18n` | Compiles `messages/` into typed message functions in `src/paraglide/` (dev and build do it themselves) |
| `pnpm lint` | ESLint with TypeScript, React Hooks and jsx-a11y rules, no warnings allowed |
| `pnpm test` | Unit tests for logic and server handlers (`node:test`) |
| `pnpm test:components` | Component tests (Vitest, jsdom, Testing Library) |
| `pnpm test:e2e` | End-to-end tests with axe scans (Playwright); run `pnpm build` first |
| `pnpm illustrations:dark` | Regenerates the dark-theme copies of the illustrations |
| `pnpm icons` | Draws the favicon and app icons from the logo's mark |
| `pnpm mcp:sign-in`, `pnpm mcp:sign-out` | Signs the local MCP server in (password typed hidden) and out ([`src/mcp/README.md`](src/mcp/README.md)) |
| `pnpm mcp` | Runs the MCP server over stdio; an agent starts it for you |
| `pnpm measure:transfer` | Walks one first visit against a running build and reports the bytes each step downloads (ADR 0009) |

`python3 scripts/build-fonts.py` makes `public/fonts` from the originals in `scripts/font-sources` (it needs
`pip install fonttools brotli`).

## Testing

| Layer | Where | Covers |
| --- | --- | --- |
| Unit | `src/**/*.test.ts` | Money, dates, insights, budgets and goals, statement parsing, crypto, auth, backup, rate limits, session events, the AI tasks, the live bank proxy, the identity check's ID number and passport rules, and the MCP server's sign-in, session and tools |
| Postgres | `src/server/store.postgres.test.ts` | The Postgres store, migrations, shared rate limits and LISTEN/NOTIFY, against a real database (`ORORA_TEST_DATABASE_URL`; CI provides one) |
| Component | `src/**/*.test.tsx` | Controls by role and name: the money field, select, tabs, sign-in form, and the idle sign-out prompt (fake timers) |
| End to end | `e2e/*.spec.ts` | Sign-in and sign-up, both onboarding paths (the identity check and a bank, or no bank), quick add, connecting a bank, importing a statement, phone layout, **an axe WCAG 2.2 AA scan of every page** (light and dark, desktop and phone), and the live bank: the same build with `live-bank` on, against a stand-in bank API |

**CI** (`.github/workflows/ci.yml`) runs all of it on every pull request, plus a Docker build that has to
report healthy. Its actions are pinned to commit SHAs (a step fails the run otherwise), and Dependabot keeps
them current. Rulesets on GitHub hold `dev` and `main` to it: changes arrive only through pull requests whose
three CI checks pass, and neither branch can be force-pushed or deleted. See [CONTRIBUTING.md](CONTRIBUTING.md)
for how to write each kind.

## Running in production

**Docker** (the image Render runs: a multi-stage build, a non-root user, a health check):

```sh
cp .env.example .env                     # then set ORORA_VAULT_SECRET (openssl rand -base64 48)
docker compose up --build                # http://localhost:3000, accounts on a volume
```

**Render:** `render.yaml` is a Blueprint for one free web service and a free Postgres. Every push to `dev`
deploys. `/api/health` answers 503 until the secret is usable and the database answers.

**Anywhere else:** `pnpm build && pnpm start` with at least `ORORA_VAULT_SECRET` set. Set `DATABASE_URL` for
Postgres; without it, accounts live in SQLite under `ORORA_DATA_DIR`, which needs a disk that survives restarts.

## Configuration

Everything is optional in development. `.env.example` documents each variable.

| Variable | Purpose |
| --- | --- |
| `ORORA_VAULT_SECRET` | **Required in production.** The pepper for stored hashes. Rotate it with `ORORA_VAULT_PREVIOUS_SECRETS`; never change it in place |
| `DATABASE_URL` | Postgres for accounts, sessions, backups and shared rate limits. Without it: SQLite in `ORORA_DATA_DIR` |
| `POSTHOG_KEY`, `POSTHOG_SECRET_KEY`, `POSTHOG_HOST` | Feature flags (evaluated on the server) and consent-first analytics |
| `ORORA_FLAGS` | Flags without PostHog, e.g. `ask-orora=on` or `live-bank=on` |
| `ANTHROPIC_API_KEY`, `ORORA_AI_MODEL`, `ORORA_AI_DAILY_LIMIT` | Ask ORORA |
| `ORORA_TRUST_PROXY` | Read the client address from proxy headers (automatic on Render) |
| `BANK_API_URL`, `BANK_API_KEY` | The live bank API that accounts with the `live-bank` flag use (the server adds the key); without them, those accounts are told it isn't set up yet |
| `VITE_MOCK_BANK` | `false` leaves the simulated bank out of the build, once every account uses the live one |

## Project layout

```
src/
  routes/           pages and API routes (TanStack Router, file-based)
  components/       React components by feature (see its README for conventions)
  hooks/            one hook per file
  lib/              isomorphic logic: money, dates, crypto, spending insights, API clients
    spending/dashboard/   the dashboard's parts: series, chart lines, budgets, goals, notes
  server/           server-only code: auth, backup, AI, flags, rate limits, store
  mcp/              the local MCP server for AI agents (see its README)
  mocks/            the mock bank and its identity check, answered inside the page
messages/           every word the app shows, one file per language (ADR 0007)
project.inlang/     the message settings: languages, file format, compiler options
e2e/                Playwright journeys and accessibility scans
docs/adr/           architecture decision records
scripts/            the source loader (for node:test and the MCP server), the illustration, icon and font
                    builders, and the transfer measurement
```

## Further reading

- [`docs/adr/`](docs/adr/): why the important choices are the way they are: padding sealed records,
  rate limits and session events across instances, the server's hash cost, the in-page mock bank,
  switching to a live bank, keeping the copy in message files, a local MCP server for agents, and sending
  fewer bytes.
- [`src/server/README.md`](src/server/README.md): the threat model, what the server stores, sign-in step by step,
  feature flags, analytics, and signing out other devices.
- [`src/lib/README.md`](src/lib/README.md), [`src/components/README.md`](src/components/README.md),
  [`src/mocks/README.md`](src/mocks/README.md), [`src/mcp/README.md`](src/mcp/README.md): conventions and how
  each part works.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): workflow, PR size, naming, tests, and writing copy.

## References and studies

The research behind design choices, and the standards the code checks itself against.

### Goal and budget charts

Goals were drawn as a timeline at first. Weighing a donut or ring instead, we found the research doesn't
favour one shape for a single share of a whole, and that a goal's real question is about time (will I make
the date at this pace?), which a running line answers and a ring can't. So goals use the same running line
as budgets, with an even pace to the due date, a projection and a table view.

- Hill, A. (2024). [Are pie charts evil? An assessment of the value of pie and donut charts compared to bar
  charts](https://journals.sagepub.com/doi/10.1177/14738716241259432). *Information Visualization*. Bars rank
  parts more precisely; pies, donuts and bars are about as accurate for a part of a whole, with little
  difference in effort.
- Skau, D. & Kosara, R. (2016). [Arcs, Angles, or Areas: Individual Data Encodings in Pie and Donut
  Charts](https://tableau.com/sites/default/files/2023-01/Skau-EuroVis-2016.pdf). *EuroVis 2016*. People read
  pies from arc length and area more than angle, and a donut is as accurate as a pie.
- Cai, X., Efstathiou, K., Xie, X., Wu, Y., Shi, Y. & Yu, L. (2018). [A Study of the Effect of Doughnut Chart
  Parameters on Proportion Estimation Accuracy](https://core.ac.uk/download/518741103.pdf). *Computer Graphics
  Forum* 37(6). The hole's size barely matters, except for the thinnest rings.
- Observable. [The truth about pie charts](https://observablehq.com/blog/truth-about-pie-charts). Much of the
  criticism of pie charts is opinion rather than research.
- Office for National Statistics (2017). [The humble pie chart: part
  2](https://digitalblog.ons.gov.uk/2017/02/28/the-humble-pie-chart-part2). When a pie or donut fits, and
  putting the key number in its middle.

### Savings goals in other money apps

- 11:FS. [Nationwide vs Monzo: tracking savings
  goals](https://11fs.com/blog/nationwide-vs-monzo-tracking-savings-goals/). How two banks show progress
  towards a goal.
- UX Collective. [What Monzo can teach us about designing for money
  habits](https://uxdesign.cc/what-monzo-can-teach-us-about-designing-for-money-habits-72e6cc30654d). A
  savings pot's progress bar leans on the pull to finish what's started.
- Emma community. [Ideas for savings tab](https://community.emma-app.com/t/ideas-for-savings-tab/5501). A user
  asks for progress shown as more than a percentage.
- Advanced Hindsight. [Learning from the lab: building better spending
  visuals](https://case-studies.advanced-hindsight.com/case-studies/SUoXS5Ob/learning-from-the-lab-building-better-spending-vi).
  A field test of a progress bar, a gauge and a stacked bar for spending limits, with mixed results.
- YNAB. [Progress bars: a guide](https://support.ynab.com/en_us/progress-bars-a-guide-SkDEhot09.md), and
  r/ynab, ["Goals doesn't make any sense to me"](https://www.reddit.com/r/ynab/comments/1ife0af/). Coloured
  progress bars need a guide of their own to say what "on track" means.

### Colour and accessibility

[`src/styles/palette.test.ts`](src/styles/palette.test.ts) checks both themes against these on every test
run, using [`src/lib/color-vision.ts`](src/lib/color-vision.ts).

- W3C (2023). [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/). Contrast for
  text (1.4.3) and for chart marks and controls (1.4.11), and never colour alone (1.4.1).
- Machado, G. M., Oliveira, M. M. & Fernandes, L. A. F. (2009). [A Physiologically-based Model for Simulation
  of Color Vision Deficiency](https://doi.org/10.1109/TVCG.2009.113). *IEEE Transactions on Visualization and
  Computer Graphics* 15(6). How the palette looks with red-green and blue-yellow colour blindness.
- Ottosson, B. (2020). [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/).
  OKLab, for how far apart two colours look.

### Security

- OWASP. [Password Storage Cheat
  Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). The key-derivation
  and hash-cost figures weighed in [ADR 0004](docs/adr/0004-key-derivation-and-server-hash-cost.md).

## License

[MIT](LICENSE)
