import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createRouter, http } from './router'

const answer = createRouter([
  http.get('/api/connections', () => Response.json({ list: true })),
  http.post('/api/connections', async ({ request }) => Response.json({ made: await request.json() }, { status: 201 })),
  http.post('/api/connections/:id/approve', ({ params }) => Response.json({ approved: params.id })),
  http.delete('/api/connections/:id', ({ params }) => new Response(null, { status: params.id === 'con_1' ? 204 : 404 })),
])

const call = (method: string, path: string, body?: unknown) =>
  answer(new Request(`http://localhost${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }))

describe('mock bank router', () => {
  it('answers by method and path', async () => {
    assert.deepEqual(await (await call('GET', '/api/connections'))?.json(), { list: true })
    const made = await call('POST', '/api/connections', { institutionId: 'fnb' })
    assert.equal(made?.status, 201)
    assert.deepEqual(await made?.json(), { made: { institutionId: 'fnb' } })
  })

  it('passes path parameters, decoded, and ignores the query string and a trailing slash', async () => {
    assert.deepEqual(await (await call('POST', '/api/connections/con%20x/approve?x=1'))?.json(), { approved: 'con x' })
    assert.equal((await call('DELETE', '/api/connections/con_1/'))?.status, 204)
  })

  it('answers nothing for a path or method it has no route for', async () => {
    assert.equal(await call('PUT', '/api/connections'), null)
    assert.equal(await call('GET', '/api/connections/con_1/approve'), null)
    assert.equal(await call('GET', '/api/connectionsX'), null)
  })
})
