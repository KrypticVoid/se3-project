import { defineConfig } from 'vitest/config'
import viteReact from '@vitejs/plugin-react'

// Component tests (*.test.tsx) in jsdom; logic and server tests run on node:test with `pnpm test`.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [viteReact()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    setupFiles: ['./src/test/setup-dom.ts'],
    restoreMocks: true,
  },
})
