import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { contrast, deltaE } from '~/lib/color-vision'

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8')

/** The hex tokens in one block: the light @theme, or the dark overrides. */
function tokens(start: string): Record<string, string> {
  const from = css.indexOf(start)
  const block = css.slice(from, css.indexOf('\n}', from))
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1] ?? '', match[2] ?? '']))
}

const light = tokens('@theme {')
const themes = { light, dark: { ...light, ...tokens(':root[data-theme="dark"] {') } }

const pairs = (names: string[]) => names.flatMap((first, i) => names.slice(i + 1).map((second) => [first, second] as const))
const worstCvd = (a: string, b: string) => Math.min(deltaE(a, b, 'protan'), deltaE(a, b, 'deutan'))

for (const [theme, colors] of Object.entries(themes)) {
  const color = (name: string) => {
    const hex = colors[name]
    assert.ok(hex, `--color-${name} is set in ${theme}`)
    return hex
  }

  describe(`${theme} palette`, () => {
    it('keeps every chart line and its comparison 3:1 against the page and cards', () => {
      for (const mark of ['chart-line', 'chart-line-2', 'chart-line-3', 'chart-context']) {
        for (const surface of ['page', 'card']) {
          assert.ok(contrast(color(mark), color(surface)) >= 3, `${mark} on ${surface}: ${contrast(color(mark), color(surface)).toFixed(2)}`)
        }
      }
    })

    it('keeps chart lines apart with full colour vision and with red-green colour blindness', () => {
      for (const [first, second] of pairs(['chart-line', 'chart-line-2', 'chart-line-3', 'chart-context'])) {
        assert.ok(deltaE(color(first), color(second)) >= 15, `${first} / ${second}: ${deltaE(color(first), color(second)).toFixed(1)}`)
        assert.ok(worstCvd(color(first), color(second)) >= 8, `${first} / ${second} colour-blind: ${worstCvd(color(first), color(second)).toFixed(1)}`)
      }
    })

    it('keeps the status colours apart, and their marks and words readable', () => {
      const status = ['success', 'warning', 'danger']
      for (const [first, second] of pairs(status)) {
        assert.ok(deltaE(color(first), color(second)) >= 15, `${first} / ${second}: ${deltaE(color(first), color(second)).toFixed(1)}`)
        assert.ok(worstCvd(color(first), color(second)) >= 8, `${first} / ${second} colour-blind: ${worstCvd(color(first), color(second)).toFixed(1)}`)
      }
      for (const statusName of status) {
        for (const surface of ['page', 'card']) {
          assert.ok(contrast(color(statusName), color(surface)) >= 3, `${statusName} on ${surface}`)
          assert.ok(contrast(color(`${statusName}-text`), color(surface)) >= 4.5, `${statusName}-text on ${surface}`)
        }
        assert.ok(contrast(color(`${statusName}-text`), color(`${statusName}-soft`)) >= 4.5, `${statusName}-text on ${statusName}-soft`)
      }
    })
  })
}
