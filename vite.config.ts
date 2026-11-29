import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    nitro({
      preset: 'node-server',
      // Fonts and illustrations keep their names between releases, so they can't be cached
      // forever like the hashed /assets/ files: a day, then refreshed in the background.
      routeRules: {
        '/fonts/**': { headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' } },
        '/illustrations/**': { headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' } },
      },
    }),
  ],
})
