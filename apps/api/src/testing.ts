/** Test helpers. Never imported by the application code. */
import { schema } from '@payli/db';
import { drizzle } from 'drizzle-orm/postgres-js';

import { createAuth } from './auth.ts';
import { memoryEmailSender } from './email.ts';

export const TEST_SECRET = 'test-secret-at-least-32-characters-long';
export const WEB_URL = 'http://localhost:3000';

/** Better Auth on a database that is never reached: for tests that send no credentials. */
export function offlineAuth() {
  return createAuth({
    db: drizzle.mock({ schema, casing: 'snake_case' }),
    secret: TEST_SECRET,
    baseURL: 'http://localhost:3001',
    emailSender: memoryEmailSender(),
    webUrl: WEB_URL,
  });
}
