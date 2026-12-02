import '@tanstack/react-start/server-only'

/**
 * The request body as bytes, or null when it's over maxBytes. Chunked requests have no Content-Length, so
 * bytes are counted as they're read, and reading stops (and the rest is cancelled) as soon as the count
 * passes maxBytes: at most maxBytes plus one chunk is ever held. Never call request.arrayBuffer(),
 * .text() or .json() on a request: they read the whole body before anything can check its size.
 */
export async function readBodyBytes(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = request.headers.get('content-length')
  if (declared !== null && !(Number(declared) <= maxBytes)) return null
  if (!request.body) return new Uint8Array(0)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/** The request body as UTF-8 text, or null when it's over maxBytes (see readBodyBytes). */
export async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  const bytes = await readBodyBytes(request, maxBytes)
  return bytes && Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')
}

/** Cross-site forms can't send JSON without a preflight, so requiring it backs up the CSRF check. */
export const saysJson = (request: Request) => /^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')
