# 9. Send fewer bytes: precompress at build, trim the fonts, load dialogs when they open

- **Status:** accepted
- **Date:** 2026-12-11
- **Code:** `vite.config.ts` (`compressPublicAssets`, `routeRules`), `scripts/build-fonts.py`, `scripts/font-sources/`,
  `src/components/ui/DialogLoading.tsx` and the five dialogs that use it, `scripts/measure-transfer.mjs`

## Context

The goal was at least 20% fewer bytes over the network. `pnpm measure:transfer` measures one first visit:
the landing page, demo sign-in, Transactions, Budgets & goals, Accounts, Overview, then a reload.

The site sits behind Cloudflare, which already compresses with Brotli on the fly. Measured against the live
site, it sends the main script in 94,393 bytes, which falls between Brotli quality 3 and 4. So the
measurement counts text at quality 4, slightly in the old build's favour.

What a first visit downloaded:

| Kind | KB sent | Share |
| --- | --- | --- |
| JavaScript | 313 | 72% |
| Fonts | 89 | 20% |
| CSS | 17 | 4% |
| HTML | 8 | 2% |
| SVG | 7 | 2% |
| API JSON | 1 | under 1% |

API JSON is tiny because the data lives in the browser (ADR 5). Most of the JavaScript is the framework:

- React DOM: 202 KB minified
- zod: 91 KB
- TanStack Router and seroval

## Decision

**Precompress the public files at build time.** Nitro writes a Brotli copy at quality 11 and a gzip copy of
every script, style sheet, SVG and text file. It serves whichever copy the browser accepts, with
`Vary: Accept-Encoding`, and Cloudflare passes an already-compressed response through. Scripts and styles
come out about 15% smaller than Cloudflare's own compression.

Only public files are precompressed. They're the same for everyone and hold no secrets, so ADR 1's concern
(compression next to secrets and attacker-chosen text) doesn't arise. Pages and API responses are left to
Cloudflare, as before.

**Trim the fonts to what ORORA uses.** `scripts/build-fonts.py` makes `public/fonts` from the Google Fonts
files kept in `scripts/font-sources`:

- **Weight axis:** each is cut to the range its `@font-face` declares. DM Sans ships 100–1000 and ORORA uses
  400–800, so its main file goes from 36 to 23 KB.
- **JetBrains Mono:** loses its code ligatures (`calt`), going from 31 to 14 KB. It only ever shows emails,
  recovery codes, ids and keys, which never form those ligatures.

A pixel comparison of four pages found only sub-pixel shading on glyph edges.

**Download a dialog's flow when it opens.** These are the statement upload, connecting a bank, quick add, and
the budget and goal forms. Most visits open none of them. Meanwhile `DialogLoading` says "Getting this
ready…", held back 300 ms so a quick download never flashes. The overview's add tile now imports the four
kinds from `quick-add-kinds.ts`, not the whole flow.

**Cache the icons and manifest for a day**, like the fonts and illustrations. Without a rule, browsers guessed
from `Last-Modified`, so just after a deploy they fetched the favicon again on every page.

## Consequences

The same visit, both builds fresh, measured side by side:

| Step | Before (KB) | After (KB) | Change |
| --- | --- | --- | --- |
| Landing | 291.9 | 235.6 | −19% |
| Sign-in and overview | 104.2 | 74.0 | −29% |
| Transactions | 10.4 | 9.3 | −11% |
| Budgets & goals | 15.8 | 12.1 | −23% |
| Accounts | 11.0 | 7.1 | −35% |
| Back to overview | 0.8 | 0.0 | |
| Reload | 3.9 | 3.2 | −18% |
| **Total** | **438.0** | **341.4** | **−22%** |

When the old build's favicon was still cached, the old total was 434.0 KB, so the saving is 21%.

- The first time each dialog opens, it waits for a download of 2–10 KB.
- The build takes a little longer.
- The fonts are generated now. To change one, update `scripts/font-sources` and run the script, which needs
  Python with `fonttools` and `brotli`.
- The scripts' 15% depends on Cloudflare passing Brotli from the origin through unchanged. After a deploy,
  `curl -sI -H 'Accept-Encoding: br' <site>/assets/<an index script>` should show `content-encoding: br` and
  the build's `.br` size.

## Alternatives considered

- **Compressing pages and API responses at the origin.** API JSON is under 1 KB a visit. Pages and API
  responses are also where secrets and attacker-influenced text can meet (ADR 1), so they're left to
  Cloudflare.
- **zod/mini.** It would save about 20 KB on the landing page, but every schema shared with the server would
  have to be rewritten.
- **Moving accented letters into their own font files.** The demo's own "Vida e Caffè" would make most
  dashboard visits fetch an extra file, which is a net loss.
- **Shorter Paraglide message wrappers.** They're 29 KB raw but under 1 KB after Brotli.
- **Preact in place of React DOM.** It's the biggest single saving, and the biggest risk.
