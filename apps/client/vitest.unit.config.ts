import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests for pure client logic (no DOM, no network). vitest is the
// workspace-hoisted copy the server uses, so no new dependency is needed.
export default defineConfig({
  // Resolve `include` relative to this package, wherever vitest is run from.
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: ['src/**/*.unit.test.ts'],
  },
});
