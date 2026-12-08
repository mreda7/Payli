import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The route tests boot PGlite (WASM Postgres) and apply every migration in `beforeAll`: about
    // 5 s locally, but on a CI runner with other packages testing at once under turbo it can pass
    // the 10 s hook default, and each new migration makes it longer. Same value as packages/db.
    hookTimeout: 20_000,
  },
});
