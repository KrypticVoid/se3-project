// Lets `node --test` run the TypeScript sources directly (Node strips types
// natively): resolves the `~/` alias to src/ and extensionless relative imports
// to .ts files, the way Vite does. No build step, no extra dependencies.
import { existsSync, statSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const src = new URL('../src/', import.meta.url)

function withExtension(url) {
  const path = fileURLToPath(url)
  if (existsSync(path) && statSync(path).isFile()) return url
  for (const suffix of ['.ts', '/index.ts']) {
    if (existsSync(path + suffix)) return pathToFileURL(path + suffix).href
  }
  return url
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('~/')) return nextResolve(withExtension(new URL(specifier.slice(2), src).href), context)
    // Only our own sources; packages resolve their own files (CommonJS ones can't take a file: URL).
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith(src.href)) {
      return nextResolve(withExtension(new URL(specifier, context.parentURL).href), context)
    }
    return nextResolve(specifier, context)
  },
})
