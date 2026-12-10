import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

const root = new URL('../../', import.meta.url).pathname
const { $schema: _schema, ...messages } = JSON.parse(readFileSync(join(root, 'messages/en.json'), 'utf8')) as Record<string, unknown>
const keys = Object.keys(messages)

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'paraglide' ? [] : sources(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('messages/en.json', () => {
  it('names every message in snake_case, starting with its area', () => {
    for (const key of keys) assert.match(key, /^[a-z]+(_[a-z0-9]+)+$/, key)
  })

  it('keeps the messages sorted, as the inlang tools write them', () => {
    assert.deepEqual(keys, [...keys].sort((a, b) => a.localeCompare(b)))
  })

  it('has no message the app never shows', () => {
    const code = sources(join(root, 'src'))
      .map((path) => readFileSync(path, 'utf8'))
      .filter((text) => text.includes("from '~/paraglide/messages.js'"))
      .join('\n')
    const unused = keys.filter((key) => !new RegExp(`\\b(?:m|messages)\\.${key}\\b`).test(code))
    assert.deepEqual(unused, [])
  })
})
