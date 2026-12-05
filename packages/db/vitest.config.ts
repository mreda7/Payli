import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Most tests boot their own PGlite (WASM Postgres); under turbo, several packages run at once
    // and a cold start alone can pass the 5 s default.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
