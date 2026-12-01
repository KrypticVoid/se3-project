import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { BRAND_COPPER, DARK, LIGHT, toDark } from '../../../scripts/illustration-palette.mjs'
import { DECORATIONS, ILLUSTRATIONS } from './illustration-names'

// Guards the illustration pipeline: the art stays in the flat pastel style, on
// palette, and every dark twin is regenerated after its light source changes.

const dir = new URL('../../../public/illustrations/', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, dir), 'utf8')
const files = readdirSync(dir).filter((f) => f.endsWith('.svg'))
const lightNames = files.filter((f) => !f.endsWith('.dark.svg')).map((f) => f.slice(0, -'.svg'.length))

const hexesIn = (svg: string) => [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0].toLowerCase())
const paletteHexes = new Set(Object.values(LIGHT))

/** Off-palette colours a single file may use on purpose. */
const EXCEPTIONS: Record<string, string[]> = {
  card: [BRAND_COPPER], // the mini ORORA mark keeps the real brand copper
}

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
      assert.deepEqual([...new Set([...svg.matchAll(/<filter id="([^"]+)"/g)].map((m) => m[1]))], ['ink'])
      for (const [, id] of svg.matchAll(/filter="url\(#([^)]+)\)"/g)) assert.equal(id, 'ink')
    })
  }
})

describe('light sources', () => {
  for (const name of lightNames) {
    it(`${name}.svg uses only the illustration palette`, () => {
      const svg = read(`${name}.svg`)
      const allowed = new Set([...paletteHexes, ...(EXCEPTIONS[name] ?? [])])
      const stray = hexesIn(svg).filter((hex) => !allowed.has(hex))
      assert.deepEqual([...new Set(stray)], [], 'add the colour to scripts/illustration-palette.mjs (with a dark value) or use one already there')
      // Colours only as palette hexes: a named colour or rgb() would slip past the dark swap.
      for (const [, attr, value = ''] of svg.matchAll(/\b(fill|stroke|stop-color|flood-color)="([^"]+)"/g)) {
        assert.ok(value === 'none' || /^#[0-9a-f]{6}$/i.test(value), `${attr}="${value}" should be a palette hex or none`)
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
    assert.ok(DARK[BRAND_COPPER], 'the brand copper follows --color-brand-copper in the dark')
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
