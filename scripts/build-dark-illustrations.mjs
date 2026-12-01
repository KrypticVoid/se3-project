// Builds the *.dark.svg twins in public/illustrations: pnpm illustrations:dark
// The light files are the source of truth; never edit a *.dark.svg by hand.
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
