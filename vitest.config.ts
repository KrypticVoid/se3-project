import { defineConfig } from 'vitest/config'
import viteReact from '@vitejs/plugin-react'

// Component tests only: *.test.tsx, rendered into a simulated DOM (jsdom) with Testing Library.
// Logic and server tests (*.test.ts) run on node:test with `pnpm test`; end-to-end ones on Playwright.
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
