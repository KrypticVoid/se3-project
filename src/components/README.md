React components. Most are presentational: routes load the dashboard and pass it down, and components render it. Some read and save data themselves, through the hooks in `src/hooks` and the clients in `src/lib`: the dialogs and flows that save as they go (Add, a transaction's sheet, the category picker, importing a statement, connecting a bank), Ask ORORA and ORORA's read, and the Profile sections.

## Conventions

- One component per file, and the file is named exactly after it (`PascalCase.tsx`), as a named export. No default exports.
- A feature with several pieces gets its own kebab-case folder (`dashboard/quick-add/`, `banking/statement/`).
- Hooks live in `src/hooks`, one per file (`useX.ts`). Providers are components, so they live here (`app/SpendingProvider.tsx`), and each context sits in its own `x-context.ts`.
- Logic that isn't a component goes in a kebab-case `.ts` module named after what it holds (`plan-forms.ts`, `review-rows.ts`), so the node tests can import it and editing a component hot-reloads in place.
- Words come from `~/paraglide/messages.js`, never written inline (see "Writing copy" in `CONTRIBUTING.md`).
- Comments only where the why isn't obvious: one short line, never a paragraph.
