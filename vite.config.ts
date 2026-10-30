import { defineConfig } from 'vite'
import tsconfigPaths from 'vite-tsconfig-paths'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

export default defineConfig({
  plugins: [
    // Resolves the `~/*` alias from tsconfig so imports stay short and refactor-safe.
    tsconfigPaths(),
    // Start = Router + SSR + server functions; it also generates src/routeTree.gen.ts from src/routes.
    tanstackStart(),
    // Must come after tanstackStart so React transforms run on the code Start emits.
    viteReact(),
    // Deployment adapter: swap the preset (node-server, vercel, netlify, cloudflare-module...) without touching app code.
    nitro({ preset: 'node-server' }),
  ],
})
