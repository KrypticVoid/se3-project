import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import tailwindcss from '@tailwindcss/vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'

// Unhashed names, so not immutable: cache for a day, then revalidate in the background.
const DAILY = { headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' } }
const ICONS = ['/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/site.webmanifest']

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    // Compiles messages/ into src/paraglide (settings in project.inlang).
    paraglideVitePlugin({ project: './project.inlang' }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    nitro({
      preset: 'node-server',
      // Brotli at its best (quality 11) and gzip, made once at build time and sent as-is (with Vary: Accept-Encoding).
      // Cloudflare compresses on the fly at about quality 4, so the scripts and styles arrive about 15% smaller.
      compressPublicAssets: { brotli: true, gzip: true },
      // Without a rule, browsers guess from Last-Modified, and fetch the favicon again on every page just after a deploy.
      routeRules: {
        '/fonts/**': DAILY,
        '/illustrations/**': DAILY,
        ...Object.fromEntries(ICONS.map((path) => [path, DAILY])),
      },
    }),
  ],
})
