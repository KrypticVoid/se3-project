import { defineConfig } from '@inlang/paraglide-js'

// One locale for now, so every request gets it without any detection.
export default defineConfig({
  outdir: './src/paraglide',
  strategy: ['baseLocale'],
})
