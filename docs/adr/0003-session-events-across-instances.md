# 3. Tell every instance when sessions end, with Postgres LISTEN/NOTIFY

- **Status:** accepted
- **Date:** 2026-12-01
- **Code:** `src/server/session-events.server.ts`, `src/server/session-bus.postgres.server.ts`

## Context

When someone signs out their other devices, changes their password, resets it, or closes their account, the
other devices must let go of the unlocked data key and the decrypted dashboard **at once**, not at their next
request. Each signed-in browser holds one server-sent-events stream (`GET /api/auth/events`). The handler
that deletes the sessions announces their token hashes to an in-memory hub, which ends the matching streams
with a reason.

That hub was a `Map` in one process. With several instances, a device whose stream is on instance A heard
nothing when the sessions were deleted on instance B. It only found out at its stream's periodic database
re-check, up to **two minutes** later, while still holding the key.

## Decision

With Postgres, every instance `LISTEN`s on one channel, `orora_sessions_ended`, and `announceEnded`
`NOTIFY`s it as well as telling this instance's streams:

```json
{ "origin": "<this instance's random id>", "reason": "signed_out_elsewhere", "tokenHashes": ["<sha-256 hex>", "…"] }
```

- Each instance delivers announcements from **other** origins to its own streams, and skips its own (already
  delivered).
- Payloads are validated (`zod`: known reason, 64-hex hashes, at most 1000). A malformed one is logged and
  ignored.
- NOTIFY payloads must stay under 8000 bytes, so hashes go 100 per message.
- Publishing isn't awaited by the request: this instance's devices are told synchronously, and a lost message
  only means another instance's devices fall back to the two-minute check.
- `postgres.js` listens on a dedicated connection and re-listens after a reconnect.
- With SQLite there's one server, so there's no bus.

The token hashes are SHA-256 of the session cookies. They're already what the `sessions` table stores, and
they can't be turned back into cookies.

## Consequences

- In a manual test with two production instances on one Postgres, "sign out other devices" on instance B
  signed out a tab whose stream was on instance A after **38 ms**. Before, it would have waited up to 2 minutes.
- NOTIFY isn't stored. An instance that is restarting or reconnecting at that moment misses the message, and
  its devices hear at their next check (within 2 minutes) or their next request, as before. Every request is
  still checked against the database, so a missed message never lets an ended session do anything new.
- Each instance keeps the reasons in its own memory for a day. A restart forgets them, and a device that was
  away then hears only "signed out", not why.

## Alternatives considered

- **Poll the sessions table more often.** Simple, but 1-second polling from every open stream is a lot of
  queries, and it still isn't instant.
- **Redis pub/sub.** It does the same job with a server we don't have. LISTEN/NOTIFY is built into the
  database we already run.
- **Sticky sessions** (one device always reaches the same instance). That depends on the load balancer, and
  doesn't help when the action happens on a different device, which is exactly this case.
