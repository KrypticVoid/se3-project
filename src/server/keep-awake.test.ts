import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { describe, it } from 'node:test'
import { keepAwake } from './keep-awake.server'

describe('keep awake', () => {
  it('does nothing off Render, or when switched off', async () => {
    let hits = 0
    const server = createServer((_req, res) => {
      hits += 1
      res.end('{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as { port: number }
      process.env.NODE_ENV = 'production'
      delete process.env.RENDER_EXTERNAL_URL
      const offRender = keepAwake(20)
      process.env.RENDER_EXTERNAL_URL = `http://127.0.0.1:${port}`
      process.env.ORORA_KEEP_AWAKE = 'false'
      const switchedOff = keepAwake(20)
      delete process.env.ORORA_KEEP_AWAKE
      process.env.RENDER_EXTERNAL_URL = 'not a web address'
      const malformed = keepAwake(20)
      malformed()
      await new Promise((r) => setTimeout(r, 120))
      offRender()
      switchedOff()
      assert.equal(hits, 0)
    } finally {
      delete process.env.ORORA_KEEP_AWAKE
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('visits the public health check on a schedule, once however often it is started', async () => {
    const hits: string[] = []
    const server = createServer((req, res) => {
      hits.push(`${req.url} ${req.headers['user-agent']}`)
      res.end('{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as { port: number }
      process.env.RENDER_EXTERNAL_URL = `http://127.0.0.1:${port}`
      process.env.NODE_ENV = 'production'
      const stop = keepAwake(50)
      keepAwake(50)
      await new Promise((r) => setTimeout(r, 280))
      stop()
      assert.ok(hits.length >= 3 && hits.length <= 6, `expected one schedule's visits, got ${hits.length}`)
      assert.ok(hits.every((h) => h === '/api/health orora-keep-awake'))
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
