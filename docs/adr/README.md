# Architecture decision records

Each record explains one decision: the problem, what was decided, what it costs, and what else was
considered. A record is never edited to say something new. A later one supersedes it and says so.

| # | Decision | Status |
| --- | --- | --- |
| [1](0001-pad-sealed-records.md) | Pad sealed records before encrypting them (what compress-then-encrypt leaked) | accepted |
| [2](0002-shared-rate-limits.md) | Share rate limits between instances through Postgres | accepted |
| [3](0003-session-events-across-instances.md) | Tell every instance when sessions end, with Postgres LISTEN/NOTIFY | accepted |
| [4](0004-key-derivation-and-server-hash-cost.md) | Stretch the password in the browser, and keep the server's scrypt cheap | accepted |
| [5](0005-mock-bank-in-the-page.md) | Answer the mock bank inside the page, not through a service worker | accepted |
| [6](0006-simulated-or-live-bank.md) | Switch between the simulated bank and a live one with a feature flag | accepted |
| [7](0007-copy-in-message-files.md) | Keep the app's words in message files, compiled by Paraglide | accepted |
| [8](0008-local-mcp-server.md) | Give agents a local MCP server that decrypts on the customer's computer | accepted |
| [9](0009-fewer-bytes-per-visit.md) | Send fewer bytes: precompress at build, trim the fonts, load dialogs when they open | accepted |

## Writing one

Copy this outline into `NNNN-short-title.md`, numbered after the last one, and add it to the table:

```markdown
# N. The decision, as a sentence

- **Status:** proposed | accepted | superseded by N
- **Date:** YYYY-MM-DD
- **Code:** the files it's about

## Context
What forces the decision: the problem, the constraints, what was measured.

## Decision
What we do, specifically enough to check the code against it.

## Consequences
What gets better, what gets worse, and what we now have to look after.

## Alternatives considered
What else would have worked, and why it wasn't chosen.
```
