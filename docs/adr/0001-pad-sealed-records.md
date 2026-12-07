# 1. Pad sealed records before encrypting them

- **Status:** accepted
- **Date:** 2026-12-01
- **Code:** `src/lib/crypto/envelope.ts`, `src/lib/spending/schema.ts` (`envelopeSchema`)

## Context

Every record ORORA keeps (a month of transactions on the device, each setting in the account backup) is
sealed in the browser: JSON, compressed with deflate, then AES-256-GCM under a data key the server never
has. The backup server stores those envelopes and sees two things about each one: **when it changes, and
how long it is**.

Encryption hides content but not length. GCM ciphertext is exactly as long as its plaintext plus a 16-byte
tag, so the stored size is the compressed size, to the byte. Compression makes that worse in two ways:

1. **The length depends on what's in the record, not only how much.** Repetitive data (the same merchant
   every week) compresses better than varied data, so two budgets lists with the same number of entries can
   differ in size because of their content.
2. **Compression combined with attacker-influenced content is a known attack pattern** (CRIME, BREACH).
   If someone can put chosen text into a record alongside secret text, for example through the reference on a
   payment they send you, which lands in an imported statement, then a guess that matches the secret compresses
   better and makes the ciphertext shorter. An observer who watches sizes across many saves could confirm
   guesses one piece at a time. That's hard to pull off here (each save is the customer's action, and the
   observer must be the server or someone who has breached it), but it is the reason "compress then encrypt"
   deserves a second look.

Before this change the server could therefore learn the exact compressed size of every setting and watch it
move by single bytes.

## Decision

Envelope **version 3** pads the compressed bytes before encryption:

```
plaintext = [length of compressed data: 4 bytes, big-endian][compressed data][zeros]
```

The total is rounded up with **Padmé** (Nikitin et al., *Reducing Metadata Leakage from Encrypted Files and
Communication with PURBs*, PETS 2019): keep only the top `floor(log2(e)) + 1` bits of a length whose
highest set bit is `e`. Padmé leaks O(log log n) bits about the size instead of O(log n), and costs at most 12%
more bytes (under 3% from 64 kB). There are 16 possible sizes between 1 kB and 2 kB, and 32 between
64 kB and 128 kB. Every record is at least **256 bytes**, so all small settings look the same.

Padding stops at the envelope's size limit rather than pushing a record over it.

From version 3 the version number is also part of the AES-GCM additional data (`usr_x|setting:goals|v3`),
so an envelope can't be relabelled as another version. Version 2 envelopes (compressed, unpadded, bound to
`usr_x|slot`) still open, so nothing already stored needs migrating; each record is re-sealed as v3 the next
time it's saved.

## Consequences

- A stored size now says roughly **how big** a record is (which of a few buckets it falls in), not exactly
  how big, and a change of a few bytes almost never shows. Adaptive compression guessing needs a size
  change to observe, so it becomes impractical. It isn't impossible: a change that crosses a bucket boundary
  still shows.
- The server still learns **when** each setting changes, and the bucket. Hiding those would need dummy
  writes on a schedule, which costs battery and quota for little gain at this scale.
- Records grow by at most 12% (an 8 MB account would be at most about 9 MB), and small ones grow to 256
  bytes. The server's caps (1.5 MB per envelope, 8 MB per account) are unchanged.
- Tests (`src/lib/crypto/crypto.test.ts`) cover Padmé's sizes and bound, that two slightly different records
  seal to the same length, that v2 still opens, and that changing the version makes an envelope refuse to
  open.

## Alternatives considered

- **Stop compressing.** This removes the content dependence, but records get several times larger and the
  exact volume (for example, the number of transactions) still shows. Padding is needed either way.
- **Pad to the next power of two.** Simpler, but up to 100% overhead, and it leaks about as little as Padmé
  only at small sizes.
- **Fixed-size records.** No leak at all, but everything would cost the largest record's size.
