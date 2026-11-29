import type { z } from 'zod'
import type { Envelope } from '~/lib/spending/schema'
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from './bytes'

/*
 * Sealing records for the device, in the browser, with the account's data key
 * (./keys.ts). Records are compressed, then encrypted with AES-256-GCM under a
 * fresh 96-bit nonce. The additional authenticated data binds each record to
 * its owner and slot ("usr_x|month:2026-11"), so ciphertext can't be swapped
 * between accounts or between months without failing to open.
 */

/** Raised when an envelope won't open: altered, swapped, or sealed under another key. */
export class VaultError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VaultError'
  }
}

const subtle = () => globalThis.crypto.subtle
const aadFor = (userId: string, slot: string) => utf8(`${userId}|${slot}`)

/** The data key, ready to use and impossible to read back out of the browser's key store. */
export const importDataKey = (raw: Uint8Array<ArrayBuffer>) =>
  subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])

async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

export async function seal(key: CryptoKey, userId: string, slot: string, value: unknown): Promise<Envelope> {
  const iv = randomBytes(12)
  const plaintext = await through(utf8(JSON.stringify(value)), new CompressionStream('deflate-raw'))
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aadFor(userId, slot) }, key, plaintext)
  return { v: 2, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) }
}

export async function open<T>(key: CryptoKey, userId: string, slot: string, envelope: Envelope, schema: z.ZodType<T>): Promise<T> {
  let json: unknown
  try {
    const compressed = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: aadFor(userId, slot) },
      key,
      fromBase64(envelope.ct),
    )
    json = JSON.parse(fromUtf8(await through(new Uint8Array(compressed), new DecompressionStream('deflate-raw'))))
  } catch {
    throw new VaultError(`Could not open ${slot}`)
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new VaultError(`Unexpected contents in ${slot}`)
  return parsed.data
}
