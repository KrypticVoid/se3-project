import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readBody, readBodyBytes } from './body.server'

/** A body of `chunks` chunks of `size` bytes with no Content-Length, counting how many were read. */
function chunked(chunks: number, size: number) {
  const read = { count: 0 }
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (read.count === chunks) return controller.close()
      read.count += 1
      controller.enqueue(new Uint8Array(size).fill(97))
    },
  })
  const request = new Request('http://localhost/', { method: 'POST', body, duplex: 'half' } as RequestInit)
  return { request, read }
}

describe('reading a request body within a limit', () => {
  it('returns the bytes, or the text, when they fit', async () => {
    const bytes = await readBodyBytes(new Request('http://localhost/', { method: 'POST', body: new Uint8Array([1, 2, 3]) }), 3)
    assert.deepEqual(bytes && [...bytes], [1, 2, 3])
    assert.equal(await readBody(new Request('http://localhost/', { method: 'POST', body: 'héllo' }), 6), 'héllo')
    assert.equal((await readBodyBytes(new Request('http://localhost/'), 10))?.byteLength, 0, 'no body')
  })

  it('refuses a declared Content-Length over the limit without reading', async () => {
    const request = new Request('http://localhost/', { method: 'POST', headers: { 'content-length': '11' }, body: 'x' })
    assert.equal(await readBodyBytes(request, 10), null)
    assert.equal(request.bodyUsed, false)
  })

  it('stops a chunked body as soon as it passes the limit, without reading the rest', async () => {
    const { request, read } = chunked(100, 1_000)
    assert.equal(await readBodyBytes(request, 2_500), null)
    assert.equal(read.count, 3, 'the third chunk crossed 2 500 bytes; the other 97 were never read')
  })

  it('accepts a chunked body that ends exactly at the limit', async () => {
    const { request } = chunked(3, 1_000)
    assert.equal((await readBodyBytes(request, 3_000))?.byteLength, 3_000)
  })
})
