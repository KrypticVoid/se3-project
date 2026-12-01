// Builds the dark-mode twin of every illustration in public/illustrations:
// <name>.svg -> <name>.dark.svg, using the palette and swap in
// scripts/illustration-palette.mjs. Run it after editing or adding an
// illustration:  pnpm illustrations:dark
//
// The light files are the source of truth; never edit a *.dark.svg by hand.
// src/components/ui/illustrations.test.ts fails if a twin is out of date.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { toDark } from './illustration-palette.mjs'

const dir = fileURLToPath(new URL('../public/illustrations/', import.meta.url))

const files = (await readdir(dir)).filter((f) => f.endsWith('.svg') && !f.endsWith('.dark.svg'))

for (const file of files) {
  const name = file.slice(0, -'.svg'.length)
  const light = await readFile(path.join(dir, file), 'utf8')
  await writeFile(path.join(dir, `${name}.dark.svg`), toDark(name, light))
}

console.log(`Wrote ${files.length} dark illustrations to public/illustrations/`)
