## What

<!-- One concern per PR. If the list below needs "and also", it is probably two PRs. -->

## Why

<!-- The problem, issue or review point this answers. -->

## How it was tested

<!-- Commands run, new or changed tests, and for UI changes a screenshot at phone and desktop width. -->

## Checklist

- [ ] One concern, small enough to review in one sitting (aim for under ~400 changed lines, excluding lockfiles and generated files)
- [ ] `pnpm check` and `pnpm build` pass locally; CI is green
- [ ] Tests cover the change (unit, component or end-to-end, whichever fits)
- [ ] Docs updated where behaviour changed (root README, module READMEs, `docs/adr/`)
- [ ] No secrets, customer data or `.env` files in the diff
