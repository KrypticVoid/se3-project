Isomorphic helpers safe for both server and client (zod schemas, formatters, shared types), and the browser's
side of talking to the server.

## When a session ends, in the browser

The server's side is in `src/server/README.md` ("Signing out other devices").

| File | Role |
| --- | --- |
| `api.ts` | `apiRequest`, every same-origin JSON request. **The 401 rule:** a 401 with the code `unauthorized` means the server no longer knows this browser's session, so `onSessionLost` hears it, with `error.reason` when the server knows why, and the auth store signs out, but only while someone is signed in. A wrong password (`invalid_credentials`), any other error, a network failure and the chat's flat error shape never sign anyone out. When the session ends, every request still in flight is stopped and rejects with `signed_out`; a caller's own signal rejects with `aborted`. |
| `auth-client.ts` | The auth store, and `endSession(reason)`, the one way a session ends here: stop requests in flight, stop the watch, drop the data key and the device's copy, run the cleanups below, tell the other tabs, then show the sign-in page, with a calm note saying why when it ended somewhere else. A 401 without a reason is checked with `GET /api/auth/session` before anyone is signed out. |
| `session-watch.ts` | Hears within about a second that the session was ended elsewhere: one tab per browser (Web Locks) holds the `GET /api/auth/events` stream, and every tab asks `GET /api/auth/session` when the page comes back into view, regains focus or goes online (at most once every 15 s). If something holds the stream back, it asks once a minute instead. |
| `session-reset.ts` | The sign-out cleanup list. A module holding something of the signed-in account's registers a cleanup with `registerSignOutCleanup`, and `endSession` runs them all without importing them: flag answers, spending requests in flight, the backup's queues, AI reads and sorts (stopped, not just forgotten), the on-device database (its synced records cleared after a revocation or a password change or reset, all of it for a closed account), and, for a closed account, the mock bank's links. |
