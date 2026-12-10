import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { DARK, LIGHT, toDark } from '../../../scripts/illustration-palette.mjs'
import { DECORATIONS, ILLUSTRATIONS } from './illustration-names'

const dir = new URL('../../../public/illustrations/', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, dir), 'utf8')
const files = readdirSync(dir).filter((file) => file.endsWith('.svg'))
const lightNames = files.filter((file) => !file.endsWith('.dark.svg')).map((file) => file.slice(0, -'.svg'.length))

const hexesIn = (svg: string) => [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((match) => match[0].toLowerCase())
const paletteHexes = new Set(Object.values(LIGHT))

describe('illustration files', () => {
  it('has a light source and a dark twin for every name, and no unregistered art', () => {
    const known = [...ILLUSTRATIONS, ...DECORATIONS] as string[]
    for (const name of known) {
      assert.ok(files.includes(`${name}.svg`), `${name}.svg is missing`)
      assert.ok(files.includes(`${name}.dark.svg`), `${name}.dark.svg is missing (pnpm illustrations:dark)`)
    }
    assert.deepEqual([...lightNames].sort(), [...known].sort(), 'add new art to src/components/ui/illustration-names.ts')
  })

  for (const file of files) {
    it(`${file} has no paint texture or misregistered fills`, () => {
      const svg = read(file)
      assert.doesNotMatch(svg, /grain/, 'the #grain stipple filter is gone; fills are flat')
      assert.doesNotMatch(svg, /feColorMatrix|feComposite/, 'no speckle masks')
      assert.doesNotMatch(svg, /translate\(4 3\)/, 'fills sit inside their ink lines, not off-register')
      // The only filter left is the hand wobble on the linework, and every use points at it.
      assert.deepEqual([...new Set([...svg.matchAll(/<filter id="([^"]+)"/g)].map((match) => match[1]))], ['ink'])
      for (const [, id] of svg.matchAll(/filter="url\(#([^)]+)\)"/g)) assert.equal(id, 'ink')
    })
  }
})

describe('light sources', () => {
  for (const name of lightNames) {
    it(`${name}.svg uses only the illustration palette`, () => {
      const svg = read(`${name}.svg`)
      const stray = hexesIn(svg).filter((hex) => !paletteHexes.has(hex))
      assert.deepEqual([...new Set(stray)], [], 'add the colour to scripts/illustration-palette.mjs (with a dark value) or use one already there')
      // Colours only as palette hexes: a named colour or rgb() would slip past the dark swap.
      // A fill may point at a gradient in the same file; its stop-colors are checked here too.
      const gradients = new Set([...svg.matchAll(/<(?:linear|radial)Gradient id="([^"]+)"/g)].map((match) => match[1]))
      for (const [, attr, value = ''] of svg.matchAll(/\b(fill|stroke|stop-color|flood-color)="([^"]+)"/g)) {
        const gradient = /^url\(#([^)]+)\)$/.exec(value)?.[1]
        if (gradient && attr !== 'stop-color') assert.ok(gradients.has(gradient), `${attr}="${value}" points at no gradient in this file`)
        else assert.ok(value === 'none' || /^#[0-9a-f]{6}$/i.test(value), `${attr}="${value}" should be a palette hex or none`)
      }
      assert.doesNotMatch(svg, /style="/, 'no inline styles; colours belong in attributes the dark swap can see')
    })
  }
})

describe('dark twins', () => {
  it('maps every palette colour except the white glint to a dark value', () => {
    for (const [role, hex] of Object.entries(LIGHT)) {
      if (role === 'glint') assert.equal(DARK[hex], undefined, 'glints stay white in the dark')
      else assert.ok(DARK[hex], `${role} (${hex}) has no dark value and would glare on navy`)
    }
  })

  for (const name of lightNames) {
    it(`${name}.dark.svg is up to date (pnpm illustrations:dark)`, () => {
      assert.equal(read(`${name}.dark.svg`), toDark(name, read(`${name}.svg`)))
    })
  }

  it('swaps in one pass, ignoring case, and marks the twin as generated', () => {
    const dark = toDark('demo', `<svg viewBox="0 0 1 1"><path fill="${LIGHT.ink.toUpperCase()}" stroke="${LIGHT.glint}"/></svg>`)
    assert.match(dark, new RegExp(`fill="${DARK[LIGHT.ink]}"`))
    assert.match(dark, /stroke="#ffffff"/)
    assert.match(dark, /<!-- GENERATED from demo\.svg/)
    // No dark value is itself a light colour, so a single pass can never chain two swaps.
    for (const value of Object.values(DARK)) assert.ok(!paletteHexes.has(value), `${value} is both a light and a dark colour`)
  })
})
