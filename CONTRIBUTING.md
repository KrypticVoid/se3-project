# Contributing to ORORA

## Workflow

1. Branch from `dev`: `feat/…`, `fix/…`, `test/…`, `docs/…`, `chore/…`, `perf/…` or `refactor/…`.
2. Make small commits in [Conventional Commits](https://www.conventionalcommits.org) style
   (`fix(money): …`). Each message says what changed and why.
3. Run `pnpm check` (typecheck, lint, unit and component tests) and `pnpm build` before you push.
4. Open a pull request into `dev` and fill in the template. CI must be green before it merges: rulesets on
   GitHub accept changes to `dev` and `main` only through pull requests whose three CI checks pass, and
   refuse force pushes and deleting either branch.
5. `dev` deploys to Render on every merge (`render.yaml`), so `dev` must always be releasable. `main` follows
   `dev` through a release PR.

## Keeping pull requests reviewable

A PR should do **one thing**, and a reviewer should be able to read it in one sitting. Aim for fewer than
~400 changed lines, not counting lockfiles and generated files such as `src/routeTree.gen.ts`.

When a change is bigger than that, split it:

- **By layer, in order.** Pure logic and its tests (`src/lib`), then the server route, then the UI that uses it.
  Each step merges on its own, with nothing that's not yet used turned on.
- **Behind a flag.** Unfinished features ship switched off (`src/lib/flags.ts`) and are switched on in a
  final, small PR.
- **Refactors separately.** Moving or renaming code goes in its own PR with no change in behaviour, so the
  diff that changes behaviour stays small.
- **Mechanical changes separately.** Formatting, lint-rule fixes and dependency bumps go in their own PRs.

For example, a release that mixes security hardening, UI fixes and a restructure is three PRs, and the
restructure itself is one PR per folder it moves.

## Naming

Name things for what they hold, so a line reads without scrolling back to see where a name came from:
`transactions.filter((transaction) => transaction.amount < 0)`, not `(t) => t.amount < 0`;
`catch (error)`, not `catch (e)`; `previous`, `context`, `element`, not `prev`, `ctx`, `el`. When the
natural name is taken in that scope, pick the role instead (`candidate`, `existing`, `row`) rather than
shadowing it. Messages are imported as `import * as messages from '~/paraglide/messages.js'`.

Short names stay where they are the convention: `i` and `j` for loop indices, `a` and `b` for a comparator
or a symmetric pair (`sort((a, b) => …)`, `contrast(a, b)`), and `x`, `y`, `cx`, `cy` for coordinates.
Keys in stored or sent formats keep their names (`iv`, `ct`, `v` in the encrypted envelope, `q` in the
address), since renaming them would break saved data and links.

## Tests

| Kind | Where | Run |
| --- | --- | --- |
| Unit (pure logic, server handlers) | `src/**/*.test.ts`, with `node:test` | `pnpm test` |
| Postgres store | `src/server/store.postgres.test.ts` | `ORORA_TEST_DATABASE_URL=… pnpm test` (CI always runs it) |
| Components (rendering, keyboard, ARIA wiring) | `src/**/*.test.tsx`, with Vitest, jsdom and Testing Library | `pnpm test:components` |
| End to end, with an axe accessibility scan of every page | `e2e/*.spec.ts`, with Playwright on desktop and a phone, light and dark | `pnpm build && pnpm test:e2e` |

Component tests use the page the way a person does: find controls by role and accessible name
(`getByRole('combobox', { name: 'Period' })`) and drive them with `user-event`. Mock only the edges: the
network (`~/lib/auth-client`, `~/lib/api`) and analytics.

End-to-end tests run the production build with a throwaway accounts file (`.data/e2e`). They sign in with
the demo account, or register a fresh address from `uniqueEmail()`, and assert only what doesn't change
from day to day (the mock bank's history moves with the date). The `live-bank` project runs a second copy of
the same build with the `live-bank` flag on, against a stand-in bank API (`e2e/fake-bank-api.mjs`). An axe violation fails the run: fix it, don't
exclude the rule.

Expected values in tests are written out as literals (`'R 1 235'`), not built with the function being
tested, so a bug in that function can't make the test agree with it.

## Writing copy

Every word a person sees or hears is in `messages/en.json`: text, labels, `aria-label`s, alt text, titles,
placeholders, toasts, and the errors the server sends to people. Components call the compiled message
(ADR 0007):

```tsx
import * as messages from '~/paraglide/messages.js'

<h1>{messages.landing_title()}</h1>
<p>{messages.overview_note_category_less_same_days_body({ amount: formatMoney(less) })}</p>
```

- **Keys** are snake_case, start with the area (`landing_`, `quick_add_`, `profile_`) and say what the text
  is, not what it says: `transactions_empty_title`, not `no_transactions_yet`. Words that mean the same thing
  everywhere start with `common_` (`common_cancel`).
- **Whole sentences.** Never join messages to make one; use a placeholder (`{amount}`) and pass the value in,
  already formatted (money and dates go through `src/lib/money.ts` and `src/lib/dates.ts`).
- **Counts** are plural variants, so each language can say them its own way:

  ```json
  "ai_toast_removed": [{
    "declarations": ["input count", "local countPlural = count: plural"],
    "selectors": ["countPlural"],
    "match": { "countPlural=one": "Removed {count} transaction.", "countPlural=other": "Removed {count} transactions." }
  }]
  ```

- **Constants hold the function**, not its result (`title: messages.landing_feature_sorted_title`), and call it when
  rendering. To choose a message by value, map values to messages (`{ groceries: messages.category_groceries }`); `messages[key]`
  keeps every message in the bundle, so ESLint refuses it.
- **Not copy:** bank data (account and merchant names), what's sent to the AI model, logs, errors meant for
  developers, and tests.

`pnpm test` fails on a message nothing uses, and on keys out of order. `pnpm lint` fails on words written
straight into JSX, and on `messages[key]`. The dev server recompiles messages
as you save; outside it, `pnpm i18n` does.

## AI-assisted changes

AI tools are welcome. The person who opens the PR owns it: they must be able to explain every line and why
it's there, and the PR description is theirs.
