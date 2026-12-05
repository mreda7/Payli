/** Test helpers. Never imported by the application code. */
import { schema } from '@payli/db';
import { drizzle } from 'drizzle-orm/postgres-js';

import { createAuth } from './auth.ts';

export const TEST_SECRET = 'test-secret-at-least-32-characters-long';

/** Drizzle client that never reaches a database: for tests that never query it. */
export function offlineDb() {
  return drizzle.mock({ schema, casing: 'snake_case' });
}

/** Better Auth on a database that is never reached: for tests that send no credentials. */
export function offlineAuth() {
  return createAuth({
    db: offlineDb(),
    secret: TEST_SECRET,
    baseURL: 'http://localhost:3001',
  });
}
