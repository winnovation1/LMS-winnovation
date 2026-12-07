import { defineConfig } from 'vitest/config';

// DB-free unit tests: pure logic and services with Prisma mocked. Unlike
// vitest.config.ts there's no globalSetup, so nothing here connects to or
// truncates any database — safe to run anywhere, including against a
// checkout whose .env points at shared infrastructure.
export default defineConfig({
  test: {
    environment: 'node',
    env: { NODE_ENV: 'test' },
    include: ['src/**/*.unit.test.ts'],
  },
});
