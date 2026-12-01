import type { z } from 'zod'
import { MAX_CIPHERTEXT_CHARS, type Envelope } from '~/lib/spending/schema'
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from './bytes'

/** Raised when an envelope won't open: altered, swapped, or sealed under another key. */
export class VaultError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VaultError'
  }
}

/** What `seal` writes. Version 2 (compressed, not padded) still opens. */
const VERSION = 3

const subtle = () => globalThis.crypto.subtle
// Binds each record to its owner and slot ("usr_x|month:2026-11"): swapped ciphertext won't open.
// From version 3 the version is bound too, so an envelope can't be passed off as another version.
const aadFor = (userId: string, slot: string, version: number) => utf8(version === 2 ? `${userId}|${slot}` : `${userId}|${slot}|v${version}`)

/** Non-extractable, so it can't be read back out of the browser's key store. */
export const importDataKey = (raw: Uint8Array<ArrayBuffer>) =>
  subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])

async function streamThrough(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

/* ----------------------------------------------------------------- padding */

// Compressing first makes the ciphertext's length depend on what's in it, not only on how much,
// and whoever stores it (the backup server) sees that length. Padding rounds it up to one of a few
// sizes, so a stored record says roughly how big it is and little else.
// See docs/adr/0001-pad-sealed-records.md.

const LENGTH_BYTES = 4
/** Every sealed record is at least this big, so small settings all look the same. */
const MIN_PADDED = 256
/** The most plaintext an envelope can carry: the schema's ciphertext limit, less GCM's 16-byte tag. */
export const MAX_PADDED = (MAX_CIPHERTEXT_CHARS / 4) * 3 - 16

/**
 * Padmé (Nikitin et al., "Reducing Metadata Leakage from Encrypted Files and Communication with
 * PURBs", 2019): keeps only the top few bits of a length, so it gives away O(log log n) bits about
 * the size instead of O(log n), for at most 12% more bytes (under 3% from 64 kB).
 */
export function padmeLength(length: number): number {
  if (length < 2) return length
  const exponent = 31 - Math.clz32(length) // floor(log2(length)), exactly
  const kept = 32 - Math.clz32(exponent) // floor(log2(exponent)) + 1
  const step = 2 ** (exponent - kept)
  return Math.ceil(length / step) * step
}

/** The padded size for `contentLength` bytes: its length, then the bytes, then zeros. Never past MAX_PADDED
 * unless the content alone is (the schema then turns it away, as before padding). */
export function paddedLength(contentLength: number): number {
  const framed = LENGTH_BYTES + contentLength
  return Math.min(Math.max(MIN_PADDED, padmeLength(framed)), Math.max(framed, MAX_PADDED))
}

function pad(content: Uint8Array): Uint8Array<ArrayBuffer> {
  const padded = new Uint8Array(paddedLength(content.length))
  new DataView(padded.buffer).setUint32(0, content.length)
  padded.set(content, LENGTH_BYTES)
  return padded
}

function unpad(padded: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (padded.length < LENGTH_BYTES) throw new VaultError('Padding is missing')
  const length = new DataView(padded.buffer, padded.byteOffset, padded.byteLength).getUint32(0)
  if (LENGTH_BYTES + length > padded.length) throw new VaultError('Padding is malformed')
  return padded.subarray(LENGTH_BYTES, LENGTH_BYTES + length)
}

/* -------------------------------------------------------------- envelopes */

export async function seal(key: CryptoKey, userId: string, slot: string, value: unknown): Promise<Envelope> {
  const iv = randomBytes(12)
  const compressed = await streamThrough(utf8(JSON.stringify(value)), new CompressionStream('deflate-raw'))
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aadFor(userId, slot, VERSION) }, key, pad(compressed))
  return { v: VERSION, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) }
}

export async function open<T>(key: CryptoKey, userId: string, slot: string, envelope: Envelope, schema: z.ZodType<T>): Promise<T> {
  let json: unknown
  try {
    const plain = new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: aadFor(userId, slot, envelope.v) },
        key,
        fromBase64(envelope.ct),
      ),
    )
    const compressed = envelope.v === 2 ? plain : unpad(plain)
    json = JSON.parse(fromUtf8(await streamThrough(compressed, new DecompressionStream('deflate-raw'))))
  } catch {
    throw new VaultError(`Could not open ${slot}`)
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new VaultError(`Unexpected contents in ${slot}`)
  return parsed.data
}
