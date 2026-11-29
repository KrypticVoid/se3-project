import { fromBase64, randomBytes, toBase64, utf8 } from './bytes'

/*
 * Account keys. Everything here runs in the browser (and in Node for tests and
 * the demo account); the server never sees a password, a recovery code or a
 * data key.
 *
 *  - Each account has a random 256-bit data key that encrypts everything on
 *    the device (./envelope.ts).
 *  - The password is stretched with PBKDF2-SHA256 (600 000 rounds, a random
 *    salt per account) and split with HKDF into two unrelated keys:
 *      auth key: sent to the server to sign in. The server stores only a slow
 *        hash of it, so its database can't be used to sign in or to recover
 *        the password without a full brute-force attack.
 *      wrap key: never leaves the browser. It encrypts the data key; that
 *        wrapped copy is what the server keeps, and it's useless without the
 *        password.
 *  - A recovery code (120 random bits) does the same job as the password, so a
 *    forgotten password doesn't lose the data. It's random enough to need no
 *    stretching.
 *  - Each signed-in device also keeps the data key wrapped by a per-session
 *    device key that only the server holds, so reloading the page doesn't ask
 *    for the password again, and signing out (or the session ending) leaves
 *    that copy unreadable.
 */

/** OWASP's 2023 recommendation for PBKDF2-HMAC-SHA256. */
export const PBKDF2_ITERATIONS = 600_000

export type KdfParams = { salt: string; iterations: number }

/** A key encrypted with AES-256-GCM: 12-byte nonce and ciphertext with its tag, base64. */
export type WrappedKey = { iv: string; ct: string }

export type AccountKeys = {
  /** Proves the password (or recovery code) to the server. Base64, 32 bytes. */
  authKey: string
  /** Encrypts and decrypts the data key. Can't be exported. */
  wrapKey: CryptoKey
}

/** What a wrapped key is for, bound into its encryption so copies can't be swapped. */
export type WrapPurpose = 'password' | 'recovery' | 'device'

/** The key couldn't be unwrapped: wrong password or code, or the copy was altered. */
export class KeyMismatchError extends Error {
  constructor() {
    super('That key doesn’t fit.')
    this.name = 'KeyMismatchError'
  }
}

const subtle = () => globalThis.crypto.subtle
const NO_SALT = new Uint8Array(0)

/** Split a high-entropy secret into the auth key and the wrap key. */
async function split(secret: BufferSource, kind: 'password' | 'recovery'): Promise<AccountKeys> {
  const ikm = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const hkdf = (part: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: NO_SALT, info: utf8(`orora/${kind}/${part}/v1`) })
  const auth = await subtle().deriveBits(hkdf('auth'), ikm, 256)
  const wrapKey = await subtle().deriveKey(hkdf('wrap'), ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { authKey: toBase64(new Uint8Array(auth)), wrapKey }
}

export const newSalt = () => toBase64(randomBytes(16))

export async function passwordKeys(password: string, kdf: KdfParams): Promise<AccountKeys> {
  const base = await subtle().importKey('raw', utf8(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits'])
  const master = await subtle().deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(kdf.salt), iterations: kdf.iterations },
    base,
    256,
  )
  return split(master, 'password')
}

/* ------------------------------------------------------------ recovery codes */

// Crockford's base32: no I, L, O or U, so a code read aloud or retyped can't be misread.
const BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_BYTES = 15
const CODE_CHARS = (CODE_BYTES * 8) / 5

/** A fresh recovery code: 120 random bits as six groups of four, e.g. "7QK2-M9XD-…". */
export function newRecoveryCode() {
  const bytes = randomBytes(CODE_BYTES)
  let bits = 0
  let value = 0
  let text = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      text += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return text.match(/.{4}/g)!.join('-')
}

/** The code's bytes, forgiving spaces, dashes, case and look-alike letters; null if it isn't a code. */
export function parseRecoveryCode(input: string): Uint8Array<ArrayBuffer> | null {
  const text = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replaceAll('O', '0')
    .replace(/[IL]/g, '1')
  if (text.length !== CODE_CHARS || [...text].some((c) => !BASE32.includes(c))) return null
  const bytes = new Uint8Array(CODE_BYTES)
  let bits = 0
  let value = 0
  let at = 0
  for (const char of text) {
    value = (value << 5) | BASE32.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bytes[at++] = (value >>> (bits - 8)) & 0xff
      bits -= 8
    }
  }
  return bytes
}

export async function recoveryKeys(code: string): Promise<AccountKeys> {
  const bytes = parseRecoveryCode(code)
  if (!bytes) throw new KeyMismatchError()
  return split(bytes, 'recovery')
}

/* ------------------------------------------------------------- the data key */

/** A fresh data key for a new account. */
export const newDataKey = () => randomBytes(32)

export async function wrapKey(raw: Uint8Array<ArrayBuffer>, key: CryptoKey, purpose: WrapPurpose): Promise<WrappedKey> {
  const iv = randomBytes(12)
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: utf8(`orora/data-key/${purpose}`) }, key, raw)
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) }
}

export async function unwrapKey(wrapped: WrappedKey, key: CryptoKey, purpose: WrapPurpose): Promise<Uint8Array<ArrayBuffer>> {
  try {
    const raw = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(wrapped.iv), additionalData: utf8(`orora/data-key/${purpose}`) },
      key,
      fromBase64(wrapped.ct),
    )
    return new Uint8Array(raw)
  } catch {
    throw new KeyMismatchError()
  }
}

/** The per-session device key the server hands back to a signed-in browser. */
export const importDeviceKey = (base64: string) =>
  subtle().importKey('raw', fromBase64(base64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
