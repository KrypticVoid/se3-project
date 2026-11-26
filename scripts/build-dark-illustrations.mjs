// Builds the dark-mode twin of every illustration in public/illustrations:
// <name>.svg -> <name>.dark.svg, by swapping the palette below. Run it after
// editing or adding an illustration:  pnpm illustrations:dark
//
// The light files are the source of truth; never edit a *.dark.svg by hand.
// #ffffff is deliberately left alone, so anything that must stay white in the
// dark (a glint, the white pill of the mini ORORA mark) uses exactly #ffffff.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = fileURLToPath(new URL('../public/illustrations/', import.meta.url))

/** Light -> dark. Lines turn to chalk, paper and knockouts sink to the dark surfaces. */
const PALETTE = {
  '#1c2550': '#e4e8f6', // ink -> chalk
  '#fffdf9': '#1a2140', // knockout -> just off the dark card
  '#f7efe2': '#283050', // paper
  '#c9d4ff': '#34418a', // sky
  '#dfe6ff': '#2a3570', // glass / lens tint
  '#9fb2ff': '#6d84ea', // water
  '#d98b6c': '#de9475', // copper
  '#5b5bf0': '#6a6af4', // indigo
  '#daf276': '#c5dc5c', // lime
  '#b4b6fa': '#4d52b8', // lavender
}

/**
 * The hero corner is a large shape on the page itself, so full-strength fills
 * glare on #0b1020. Its fills drop a step further than the spot illustrations.
 */
const OVERRIDES = {
  'hero-corner': {
    '#d98b6c': '#a8684f',
    '#b4b6fa': '#3c4196',
    '#1c2550': '#c9d0ea',
  },
}

const hexPattern = new RegExp(Object.keys(PALETTE).join('|'), 'gi')

const files = (await readdir(dir)).filter((f) => f.endsWith('.svg') && !f.endsWith('.dark.svg'))

for (const file of files) {
  const name = file.slice(0, -'.svg'.length)
  const map = { ...PALETTE, ...OVERRIDES[name] }
  const light = await readFile(path.join(dir, file), 'utf8')
  const dark = light
    .replace(hexPattern, (hex) => map[hex.toLowerCase()] ?? hex)
    // Flag the output as generated, right after the opening <svg> tag.
    .replace(/(<svg[^>]*>)/, `$1\n  <!-- GENERATED from ${file} by scripts/build-dark-illustrations.mjs. Do not edit. -->`)
  await writeFile(path.join(dir, `${name}.dark.svg`), dark)
}

console.log(`Wrote ${files.length} dark illustrations to public/illustrations/`)
