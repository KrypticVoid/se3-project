# 4. Stretch the password in the browser, and keep the server's scrypt cheap

- **Status:** accepted
- **Date:** 2026-12-01 (recording a decision made on 29 Nov 2026)
- **Code:** `src/lib/crypto/keys.ts`, `src/server/auth.server.ts`

## Context

ORORA encrypts each customer's data in the browser with a random data key. The password has to do two
things without the server ever seeing it:

1. **Prove who you are** to the server.
2. **Unlock the data key**, which is stored on the server wrapped (encrypted) under a key only the password
   can produce.

The server has to store something it can check sign-ins against. That something must not help an attacker
who steals the database, and checking it must not let a flood of sign-ins take the server down. The server
is Render's free plan: 0.1 of a CPU and 512 MB of memory.

## Decision

**In the browser** (`keys.ts`): PBKDF2-HMAC-SHA256 with **600 000 iterations** (OWASP's 2023 figure) and a
random 16-byte salt per account turns the password into a 256-bit master secret. HKDF then splits that into
two unrelated keys:

- an **auth key**, sent to the server to prove the password;
- a **wrap key**, which never leaves the browser and unwraps the data key.

Knowing the auth key tells you nothing about the wrap key (they're separate HKDF outputs), so even the server
can't decrypt anything with what it receives.

**On the server** (`auth.server.ts`): `scrypt(HMAC-SHA256(pepper, authKey), salt, N=2^12, r=8, p=1)`, stored as
`s2$<secret id>$12$<salt>$<hash>`. The pepper is `ORORA_VAULT_SECRET`, which lives in the environment and never
in the database.

### Why N=2^12, when OWASP suggests 2^17 for passwords

Measured with Node 26 on one core:

| | Time | Memory |
| --- | --- | --- |
| PBKDF2-SHA256, 600 000 iterations (the browser's step) | 107 ms | none |
| scrypt N=2^12, r=8 (chosen) | 9 ms | 4 MiB |
| scrypt N=2^14 (the first release) | 55 ms | 16 MiB |
| scrypt N=2^17 (OWASP's password figure) | 392 ms | 128 MiB |

- **The server isn't hashing a password.** It hashes a 256-bit key that's random-looking and impossible to
  guess directly. OWASP's figures assume a human-chosen password arrives at the server; here, the slow step
  for passwords already happened in the browser.
- **An attacker with a stolen database can't test anything** without the pepper, which isn't in it.
- **An attacker with the database and the pepper** must guess passwords, and every guess costs the full
  PBKDF2 (107 ms on a CPU) plus the scrypt. scrypt's job here is to add memory-hardness that PBKDF2 lacks:
  4 MiB per guess limits how many guesses a GPU can run at once.
- **The server pays for every check**: each sign-in, recovery, password change, and (deliberately) each
  attempt for an email with no account, so timing doesn't reveal which emails exist. On 0.1 CPU, 2^17
  would be about 4 s of wall time and 128 MiB per check: four sign-ins at once would exhaust the instance's
  memory. The first release used 2^14, which made sign-in visibly slow on the free plan. 2^12 is about 0.1 s
  there.
- **Online guessing** is bounded by rate limits, not by hash cost: 10 wrong passwords per account and
  address per 15 minutes, 100 per account per hour (ADR 0002).

## Consequences

- An offline attack costs roughly PBKDF2-600k plus 4 MiB of scrypt per guess, and only with the pepper.
- The cost can be raised without anyone resetting anything. The hash records its own `logN`, `verifyKey`
  reports a hash made with other settings as stale, and the sign-in handler re-makes it with the current
  settings while it has the key. The 2^14 hashes from the first release are already upgraded this way.
- The pepper rotates the same way (`ORORA_VAULT_PREVIOUS_SECRETS`).

## Alternatives considered

- **scrypt at OWASP's 2^17.** Rejected for the memory and CPU reasons above, on this hosting.
- **Argon2id.** It's OWASP's first choice, and Node 26 has it built in (`crypto.argon2`). It would be a new
  hash format (an `a1$…` prefix next to `s1`/`s2`) adopted at each person's next sign-in, the same way the
  `s1` → `s2` move worked. It's worth doing when the hosting has more than 0.1 CPU; at the same memory it
  isn't cheaper.
- **Sending the password and hashing it on the server.** That's the usual design, but the server would then
  see the password, and so could derive the wrap key and read the data. That defeats end-to-end encryption.
