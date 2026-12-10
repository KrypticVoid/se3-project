# 7. Keep the app's words in message files, compiled by Paraglide

- **Status:** accepted
- **Date:** 2026-12-10
- **Code:** `messages/en.json`, `project.inlang/`, `src/paraglide/` (generated), `src/lib/messages.test.ts`

## Context

Every label, sentence, toast and error was written inline in the component or module that showed it: over
a thousand strings across about 160 files. That made the copy hard to review as a whole, hard to hand to a
writer, and impossible to translate without touching every file.

ORORA is English only for now, but it's a South African product, and a second language is a likely request.
Whatever holds the copy has to stay light: the app is meant to load fast on mid-range phones, and the
dashboard alone shows hundreds of strings.

## Decision

**All copy lives in `messages/en.json`**, one file per language, in the inlang message format. A key names
where the words are used and what they are (`landing_title`, `quick_add_amount_label`), not the words
themselves, so the wording can change without touching code.

**Paraglide JS compiles the file into one typed function per message** (`messages.landing_title()`), generated into
`src/paraglide/` by the Vite plugin in dev, build and component tests, and by `pnpm i18n` before the
typecheck and unit tests. The output isn't committed.

- A wrong key or a missing placeholder is a type error, not a blank on screen.
- Each page's bundle carries only the messages it uses. Unused ones are tree-shaken away. The runtime added
  about 1 KB gzipped.
- Placeholders, plurals (`Intl.PluralRules`) and markup for emphasis and links are part of the message, so
  a sentence is never stitched together in code.
- The message-format plugin is loaded from `node_modules` (pinned in the lockfile), not from a CDN, so a
  build never fetches code.

**A test keeps the file honest** (`src/lib/messages.test.ts`): keys are snake_case and sorted the way the
inlang tools write them, and every message is used somewhere in `src`. ESLint refuses `messages[key]`, which would
keep every message in the bundle.

**What isn't copy** stays in code: bank data (account and merchant names, from a real bank or the simulated
one), what's sent to the AI model (prompts and tool descriptions), logs, errors meant for developers, and
tests.

## Consequences

- Adding a language is a translation file, the locale in `project.inlang/settings.json`, and a way to pick it:
  a `cookie` or `preferredLanguage` strategy in `project.inlang/paraglide.config.ts`, with
  `paraglideMiddleware` in the server entry so each request renders in its own language. Money and dates are
  already formatted with `Intl`.
- A message used in a module-level constant is stored as the function (`title: messages.landing_title`) and called
  when rendering, so it's read in the current locale.
- Each message is a small function, so the bundle grows by a few bytes a message compared to inline strings.
- Fresh clones need `pnpm i18n` (or any of `pnpm dev`, `pnpm build`, `pnpm check`) before the editor finds
  `~/paraglide/messages.js`.

## Alternatives considered

- **i18next with react-i18next.** The most common choice, but it resolves keys from a dictionary at runtime:
  every page ships the whole dictionary plus a runtime of about 40 KB, and keys aren't checked unless the
  types are generated separately.
- **Lingui.** Compiled catalogs and small, but it needs a Babel or SWC macro in the build, and messages are
  extracted from the source rather than owned in one file.
- **A hand-written `t()` over a typed object.** No dependency, but it would have to reinvent plurals,
  markup, tree-shaking and the tooling translators use, and it would be ours to maintain.
